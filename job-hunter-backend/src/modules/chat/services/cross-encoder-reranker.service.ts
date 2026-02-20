import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Result from the cross-encoder reranker.
 * Higher score = more relevant to the query.
 */
export interface RerankerResult {
  index: number;
  score: number;
}

interface ClassificationOutput {
  label: string;
  score: number;
}

/**
 * CrossEncoderRerankerService provides semantic reranking using a cross-encoder model.
 *
 * WHY a cross-encoder is better than cosine similarity:
 * - Cosine similarity (bi-encoder) compares pre-computed embeddings independently.
 *   It can't see the relationship between query and document.
 * - A cross-encoder takes both query AND document as a single input,
 *   allowing it to understand contextual relationships.
 *
 * Supports two providers:
 * - "local": Runs BAAI/bge-reranker-v2-m3 via @huggingface/transformers (ONNX runtime)
 * - "jina": Calls Jina Reranker cloud API (lighter on resources)
 */
@Injectable()
export class CrossEncoderRerankerService implements OnModuleInit {
  private readonly logger = new Logger(CrossEncoderRerankerService.name);
  private readonly provider: 'local' | 'jina';
  private readonly jinaApiKey: string;
  private readonly jinaRerankerApiUrl: string;
  private readonly jinaRerankerModel: string;
  private readonly rerankerModel: string;

  // Lazy-loaded local pipeline
  private localPipeline:
    | ((text: string, text2: string) => Promise<ClassificationOutput>)
    | null = null;
  private pipelineLoading: Promise<typeof this.localPipeline> | null = null;

  constructor(private readonly configService: ConfigService) {
    this.provider = this.configService.get<string>(
      'RERANKER_PROVIDER',
      'local',
    ) as 'local' | 'jina';
    this.jinaApiKey = this.configService.get<string>('JINA_API_KEY', '');
    this.jinaRerankerApiUrl = this.configService.get<string>(
      'JINA_RERANKER_API_URL',
      'https://api.jina.ai/v1/rerank',
    );
    this.jinaRerankerModel = this.configService.get<string>(
      'JINA_RERANKER_MODEL',
      'jina-reranker-v2-base-multilingual',
    );
    this.rerankerModel = this.configService.get<string>(
      'RERANKER_MODEL',
      'BAAI/bge-reranker-v2-m3',
    );
  }

  onModuleInit(): void {
    if (this.provider === 'local') {
      this.logger.log(
        `Initializing local cross-encoder reranker: ${this.rerankerModel}`,
      );
      // Start loading in background so it's ready when needed
      this.loadLocalPipeline().catch((err: unknown) => {
        this.logger.error(
          'Failed to pre-load local reranker pipeline. ' +
            'Will retry on first rerank call.',
          err,
        );
      });
    } else {
      this.logger.log('Using Jina cloud reranker');
    }
  }

  /**
   * Rerank a list of documents against a query.
   * Returns results sorted by relevance score (highest first).
   *
   * @param query - The search query or user message
   * @param documents - Array of document texts to rerank
   * @param topK - Number of top results to return
   */
  async rerank(
    query: string,
    documents: string[],
    topK: number,
  ): Promise<RerankerResult[]> {
    if (documents.length === 0) return [];

    try {
      if (this.provider === 'jina') {
        return this.rerankWithJina(query, documents, topK);
      }
      return this.rerankLocally(query, documents, topK);
    } catch (error) {
      this.logger.error(
        `Reranking failed with provider "${this.provider}": ${String(error)}`,
      );
      // Graceful degradation: return documents in original order
      return documents.slice(0, topK).map((_, i) => ({ index: i, score: 0 }));
    }
  }

  // --- Local ONNX-based reranking ---

  private async rerankLocally(
    query: string,
    documents: string[],
    topK: number,
  ): Promise<RerankerResult[]> {
    const pipelineFn = await this.getLocalPipeline();
    if (!pipelineFn) {
      this.logger.warn('Local pipeline not available, skipping reranking');
      return documents.slice(0, topK).map((_, i) => ({ index: i, score: 0 }));
    }

    const results: RerankerResult[] = [];

    // Process in batches to avoid memory issues
    const batchSize = 8;
    for (let i = 0; i < documents.length; i += batchSize) {
      const batchEnd = Math.min(i + batchSize, documents.length);

      for (let j = i; j < batchEnd; j++) {
        const output = await pipelineFn(query, documents[j]);
        const score = output?.score ?? 0;
        results.push({
          index: j,
          score: this.sigmoid(score),
        });
      }
    }

    // Sort by score descending and take topK
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, topK);
  }

  private async getLocalPipeline(): Promise<typeof this.localPipeline> {
    if (this.localPipeline) return this.localPipeline;

    if (this.pipelineLoading) return this.pipelineLoading;

    this.pipelineLoading = this.loadLocalPipeline();
    return this.pipelineLoading;
  }

  private async loadLocalPipeline(): Promise<typeof this.localPipeline> {
    try {
      // Dynamic import because @huggingface/transformers is ESM
      const transformers = await import('@huggingface/transformers');

      // Disable local model check to always download from HF Hub on first use
      transformers.env.allowLocalModels = false;

      this.logger.log(`Loading reranker model: ${this.rerankerModel}...`);
      const startTime = Date.now();

      const pipe = await transformers.pipeline(
        'text-classification',
        this.rerankerModel,
      );

      // Wrap the pipeline to match our expected interface
      this.localPipeline = async (
        text: string,
        text2: string,
      ): Promise<ClassificationOutput> => {
        // For cross-encoders, we pass the text pair as separate positional args
        const result = await (
          pipe as (
            input: string[],
            options?: Record<string, unknown>,
          ) => Promise<ClassificationOutput[]>
        )([`${text} [SEP] ${text2}`]);
        return result[0] ?? { label: '', score: 0 };
      };

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      this.logger.log(`Reranker model loaded in ${elapsed}s`);

      return this.localPipeline;
    } catch (error) {
      this.pipelineLoading = null;
      throw error;
    }
  }

  // --- Jina cloud reranking ---

  private async rerankWithJina(
    query: string,
    documents: string[],
    topK: number,
  ): Promise<RerankerResult[]> {
    if (!this.jinaApiKey) {
      throw new Error(
        'JINA_API_KEY is required when RERANKER_PROVIDER is "jina"',
      );
    }

    const response = await fetch(`${this.jinaRerankerApiUrl}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.jinaApiKey}`,
      },
      body: JSON.stringify({
        model: this.jinaRerankerModel,
        query,
        documents,
        top_n: topK,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Jina API error (${response.status}): ${errorText}`);
    }

    const data = (await response.json()) as {
      results: Array<{
        index: number;
        relevance_score: number;
      }>;
    };

    return data.results.map((r) => ({
      index: r.index,
      score: r.relevance_score,
    }));
  }

  /**
   * Sigmoid function to normalize raw logits to [0, 1] range.
   * Cross-encoders output raw logits; sigmoid makes them comparable.
   */
  private sigmoid(x: number): number {
    return 1 / (1 + Math.exp(-x));
  }
}
