import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserCvChunk } from '../../users/entities/user-cv-chunk.entity';
import { Job } from '../../jobs/entities/job.entity';
import { EmbeddingsService } from '../../embeddings/embeddings.service.js';
import { SearchHit } from '../../search/interfaces/search.interfaces.js';
import { RerankedJob } from '../interfaces/chat.interfaces.js';

@Injectable()
export class RerankerService {
  private readonly logger = new Logger(RerankerService.name);

  constructor(
    @InjectRepository(UserCvChunk)
    private readonly cvChunkRepository: Repository<UserCvChunk>,
    @InjectRepository(Job)
    private readonly jobsRepository: Repository<Job>,
    private readonly embeddingsService: EmbeddingsService,
  ) {}

  async rerankForUser(
    userId: string,
    searchHits: SearchHit[],
    topK: number,
  ): Promise<RerankedJob[]> {
    if (searchHits.length === 0) return [];

    const cvEmbeddings = await this.getUserCvEmbeddings(userId);

    // No CV uploaded — return search results in original order
    if (cvEmbeddings.length === 0) {
      this.logger.log('No CV embeddings found, skipping personalized reranking');
      return searchHits.slice(0, topK).map((hit) => ({
        hit,
        personalizedScore: 0,
      }));
    }

    const reranked: RerankedJob[] = [];

    for (const hit of searchHits) {
      const jobEmbedding = await this.getJobEmbedding(hit.id);

      if (!jobEmbedding) {
        // No embedding for this job — use search score only
        reranked.push({
          hit,
          personalizedScore: 0,
        });
        continue;
      }

      // Max-pool: take the highest similarity across all CV chunks
      const maxSimilarity = Math.max(
        ...cvEmbeddings.map((cvVec) =>
          this.cosineSimilarity(cvVec, jobEmbedding),
        ),
      );

      reranked.push({
        hit,
        personalizedScore: maxSimilarity,
      });
    }

    // Combined score: 60% search relevance + 40% personalized match
    reranked.sort((a, b) => {
      const scoreA =
        0.6 * (a.hit._score ?? 0) + 0.4 * a.personalizedScore;
      const scoreB =
        0.6 * (b.hit._score ?? 0) + 0.4 * b.personalizedScore;
      return scoreB - scoreA;
    });

    return reranked.slice(0, topK);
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
