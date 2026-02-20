import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserCvChunk } from '../../users/entities/user-cv-chunk.entity';
import { Job } from '../../jobs/entities/job.entity';
import { EmbeddingsService } from '../../embeddings/embeddings.service.js';
import { SearchHit } from '../../search/interfaces/search.interfaces.js';
import { RerankedJob } from '../interfaces/chat.interfaces.js';
import { CrossEncoderRerankerService } from './cross-encoder-reranker.service.js';

/**
 * RerankerService orchestrates a two-stage reranking pipeline:
 *
 * 1. Cross-encoder reranking: Uses BAAI/bge-reranker-v2-m3 (or Jina cloud)
 *    to score how relevant each job is to the user's query.
 *    This is the MAIN ranking signal — cross-encoders understand context
 *    much better than cosine similarity.
 *
 * 2. CV personalization: Compares job embeddings to the user's CV embeddings
 *    to boost jobs that match the user's background.
 *    This is a SECONDARY signal for personalization.
 *
 * Final score = 70% cross-encoder + 30% CV-personalization
 */
@Injectable()
export class RerankerService {
  private readonly logger = new Logger(RerankerService.name);

  constructor(
    @InjectRepository(UserCvChunk)
    private readonly cvChunkRepository: Repository<UserCvChunk>,
    @InjectRepository(Job)
    private readonly jobsRepository: Repository<Job>,
    private readonly embeddingsService: EmbeddingsService,
    private readonly crossEncoder: CrossEncoderRerankerService,
  ) {}

  async rerankForUser(
    userId: string,
    searchHits: SearchHit[],
    topK: number,
  ): Promise<RerankedJob[]> {
    if (searchHits.length === 0) return [];

    // Stage 1: Cross-encoder reranking
    // Build document texts for the cross-encoder
    const documents = searchHits.map(
      (hit) =>
        `${hit.title} at ${hit.company}. ${(hit.description || '').substring(0, 500)}`,
    );

    // Use the job title + company as a summary query
    // The cross-encoder will score each document against this query
    const query = searchHits[0]
      ? `Find relevant jobs matching: ${searchHits[0].title}`
      : '';

    let crossEncoderScores: Map<number, number> = new Map();
    try {
      const reranked = await this.crossEncoder.rerank(
        query,
        documents,
        searchHits.length, // Get scores for all, we'll combine with CV scores
      );
      for (const result of reranked) {
        crossEncoderScores.set(result.index, result.score);
      }
      this.logger.log(`Cross-encoder reranked ${reranked.length} documents`);
    } catch (error) {
      this.logger.error(
        'Cross-encoder reranking failed, falling back to search scores only',
        error,
      );
      // Fallback: use normalized search scores
      crossEncoderScores = new Map(
        searchHits.map((hit, i) => [i, hit._score ?? 0]),
      );
    }

    // Stage 2: CV personalization scoring
    const cvEmbeddings = await this.getUserCvEmbeddings(userId);
    const personalizedScores: Map<number, number> = new Map();

    if (cvEmbeddings.length > 0) {
      for (let i = 0; i < searchHits.length; i++) {
        const jobEmbedding = await this.getJobEmbedding(searchHits[i].id);
        if (jobEmbedding) {
          const maxSimilarity = Math.max(
            ...cvEmbeddings.map((cvVec) =>
              this.cosineSimilarity(cvVec, jobEmbedding),
            ),
          );
          personalizedScores.set(i, maxSimilarity);
        }
      }
    }

    // Stage 3: Combine scores
    // 70% cross-encoder relevance + 30% CV personalization
    const combined: RerankedJob[] = searchHits.map((hit, i) => {
      const ceScore = crossEncoderScores.get(i) ?? 0;
      const cvScore = personalizedScores.get(i) ?? 0;
      const finalScore = 0.7 * ceScore + 0.3 * cvScore;

      return {
        hit,
        personalizedScore: finalScore,
      };
    });

    // Sort by combined score descending
    combined.sort((a, b) => b.personalizedScore - a.personalizedScore);

    return combined.slice(0, topK);
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB);
    if (denominator === 0) return 0;

    return dotProduct / denominator;
  }

  private async getUserCvEmbeddings(userId: string): Promise<number[][]> {
    const chunks = await this.cvChunkRepository.find({
      where: { userId },
      order: { chunkIndex: 'ASC' },
    });

    const embeddings: number[][] = [];
    for (const chunk of chunks) {
      if (!chunk.vector) continue;
      const vector = this.embeddingsService.deserializeVector(chunk.vector);
      if (vector) embeddings.push(vector);
    }

    return embeddings;
  }

  private async getJobEmbedding(jobId: string): Promise<number[] | null> {
    const job = await this.jobsRepository.findOne({
      where: { id: jobId },
      select: ['id', 'embedding'],
    });

    if (!job?.embedding) return null;
    return this.embeddingsService.deserializeVector(job.embedding);
  }
}
