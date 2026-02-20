import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ElasticsearchService } from '@nestjs/elasticsearch';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Job } from '../../jobs/entities/job.entity.js';
import { EmbeddingsService } from '../../embeddings/embeddings.service.js';
import { EMBEDDING_DIMENSIONS } from '../../embeddings/interfaces/embedding.interfaces.js';
import {
  JOBS_INDEX_PREFIX,
  JOBS_READ_ALIAS,
  JOBS_WRITE_ALIAS,
  JOBS_INDEX_VERSION,
  JOBS_INDEX_SETTINGS,
  versionedIndexName,
} from '../constants/index-mappings.js';
import {
  DEFAULT_SCORING_WEIGHTS,
  CANDIDATE_POOL_SIZE,
  MIN_COMBINED_SCORE,
} from '../constants/scoring.js';
import {
  SearchHit,
  JobDocument,
  PaginatedSearchResult,
  ScoreBreakdown,
  ScoringWeights,
  PaginationCursor,
} from '../interfaces/search.interfaces.js';
import { EmbeddingCacheService } from '../../../infrastructure/cache/embedding-cache.service.js';

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private readonly readAlias = JOBS_READ_ALIAS;
  private readonly writeAlias = JOBS_WRITE_ALIAS;

  private static readonly DEFAULT_PAGE_SIZE = 20;
  private static readonly MAX_PAGE_SIZE = 50;

  constructor(
    private readonly elasticsearchService: ElasticsearchService,
    private readonly embeddingsService: EmbeddingsService,
    private readonly embeddingCache: EmbeddingCacheService,
    @InjectQueue('reindex-queue') private readonly reindexQueue: Queue,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureIndex();
    await this.scheduleReindexJobs();
  }

  private async ensureIndex(): Promise<void> {
    const targetIndex = versionedIndexName(JOBS_INDEX_VERSION);

    try {
      const aliasExists = await this.elasticsearchService.indices.existsAlias({
        name: this.readAlias,
      });

      if (aliasExists) {
        const aliasInfo = await this.elasticsearchService.indices.getAlias({
          name: this.readAlias,
        });
        const currentIndices = Object.keys(aliasInfo);

        if (currentIndices.includes(targetIndex)) {
          this.logger.log(`Aliases already point to ${targetIndex}`);
          await this.elasticsearchService.indices.putMapping({
            index: targetIndex,
            properties: JOBS_INDEX_SETTINGS.mappings.properties,
          });
          return;
        }

        this.logger.log(
          `Alias points to ${currentIndices.join(', ')}, migrating to ${targetIndex}`,
        );
        await this.createVersionedIndex(targetIndex);
        const oldIndex = currentIndices[0];

        try {
          await this.elasticsearchService.reindex({
            source: { index: oldIndex },
            dest: { index: targetIndex },
          });
          this.logger.log(`Data reindexed from ${oldIndex} to ${targetIndex}`);
        } catch (reindexError) {
          this.logger.warn(
            `Reindex from ${oldIndex} to ${targetIndex} failed (likely dimension change). ` +
              `Starting with empty index. Use force-reindex to repopulate.`,
            reindexError,
          );
        }

        await this.elasticsearchService.indices.updateAliases({
          actions: [
            { remove: { index: oldIndex, alias: this.readAlias } },
            { remove: { index: oldIndex, alias: this.writeAlias } },
            { add: { index: targetIndex, alias: this.readAlias } },
            {
              add: {
                index: targetIndex,
                alias: this.writeAlias,
                is_write_index: true,
              },
            },
          ],
        });
        this.logger.log(`Aliases swapped from ${oldIndex} to ${targetIndex}`);
        return;
      }

      const bareExists = await this.elasticsearchService.indices.exists({
        index: JOBS_INDEX_PREFIX,
      });

      if (bareExists) {
        this.logger.log(
          `Migrating bare index "${JOBS_INDEX_PREFIX}" to ${targetIndex}`,
        );
        await this.createVersionedIndex(targetIndex);
        await this.elasticsearchService.reindex({
          source: { index: JOBS_INDEX_PREFIX },
          dest: { index: targetIndex },
        });
        await this.elasticsearchService.indices.delete({
          index: JOBS_INDEX_PREFIX,
        });
        await this.elasticsearchService.indices.updateAliases({
          actions: [
            { add: { index: targetIndex, alias: this.readAlias } },
            {
              add: {
                index: targetIndex,
                alias: this.writeAlias,
                is_write_index: true,
              },
            },
          ],
        });
        this.logger.log(
          `Migration complete: ${JOBS_INDEX_PREFIX} -> ${targetIndex} with aliases`,
        );
        return;
      }

      await this.createVersionedIndex(targetIndex);
      await this.elasticsearchService.indices.updateAliases({
        actions: [
          { add: { index: targetIndex, alias: this.readAlias } },
          {
            add: {
              index: targetIndex,
              alias: this.writeAlias,
              is_write_index: true,
            },
          },
        ],
      });
      this.logger.log(`Created ${targetIndex} with read/write aliases`);
    } catch (error) {
      this.logger.error('Failed to ensure index with aliases', error);
    }
  }

  private async createVersionedIndex(indexName: string): Promise<void> {
    const exists = await this.elasticsearchService.indices.exists({
      index: indexName,
    });
    if (!exists) {
      await this.elasticsearchService.indices.create({
        index: indexName,
        ...JOBS_INDEX_SETTINGS,
      });
    }
  }

  // Scheduled jobs

  private async scheduleReindexJobs(): Promise<void> {
    const MISSING_CRON = '*/15 * * * *';
    const STALE_CRON = '0 */2 * * *';
    const MISSING_JOB_ID = 'check-missing-es-docs-job';
    const STALE_JOB_ID = 'reindex-stale-docs-job';

    const repeatableJobs = await this.reindexQueue.getRepeatableJobs();
    for (const job of repeatableJobs) {
      if (job.id === MISSING_JOB_ID || job.id === STALE_JOB_ID) {
        await this.reindexQueue.removeRepeatableByKey(job.key);
      }
    }

    await this.reindexQueue.add(
      'check-missing-es-docs',
      {},
      {
        repeat: { pattern: MISSING_CRON },
        jobId: MISSING_JOB_ID,
      },
    );
    this.logger.log(`Scheduled check-missing-es-docs job: ${MISSING_CRON}`);

    await this.reindexQueue.add(
      'reindex-stale-docs',
      {},
      {
        repeat: { pattern: STALE_CRON },
        jobId: STALE_JOB_ID,
      },
    );
    this.logger.log(`Scheduled reindex-stale-docs job: ${STALE_CRON}`);
  }

  async indexJob(job: Job): Promise<void> {
    this.logger.log(`Indexing job ${job.id} to Elasticsearch`);
    try {
      const document: JobDocument = {
        title: job.title,
        company: job.company,
        description: job.description,
        location: job.location,
        source: job.source,
        url: job.url,
        postedAt: job.postedAt,
        createdAt: job.scrapedAt,
        updatedAt: job.updatedAt,
      };

      if (job.embedding) {
        const vector = this.embeddingsService.deserializeVector(job.embedding);
        if (!vector) {
          throw new Error(
            `Invalid embedding format for job ${job.id}: deserialization returned null`,
          );
        }
        if (vector.length !== EMBEDDING_DIMENSIONS) {
          throw new Error(
            `Embedding dimension mismatch for job ${job.id}: ` +
              `expected ${EMBEDDING_DIMENSIONS}, got ${vector.length}`,
          );
        }
        document.embedding = vector;
      }

      await this.elasticsearchService.index({
        index: this.writeAlias,
        id: job.id,
        document,
      });
    } catch (error) {
      this.logger.error(`Failed to index job ${job.id}`, error);
      throw error;
    }
  }

  // separate retrieval + application-layer ranking

  async search(params: {
    query?: string;
    location?: string;
    offset?: number;
    pageSize?: number;
    debug?: boolean;
  }): Promise<PaginatedSearchResult> {
    const { query, location, debug } = params;
    const offset = params.offset ?? 0;
    this.logger.log(
      `Searching: query="${query}", location="${location}", offset=${offset}`,
    );

    const effectivePageSize = Math.min(
      params.pageSize ?? SearchService.DEFAULT_PAGE_SIZE,
      SearchService.MAX_PAGE_SIZE,
    );

    const weights = DEFAULT_SCORING_WEIGHTS;

    try {
      // Step 1: Retrieve candidates
      let bm25Results = new Map<
        string,
        { source: Record<string, unknown>; bm25Score: number }
      >();
      let knnResults = new Map<
        string,
        { source: Record<string, unknown>; knnScore: number }
      >();

      if (!query) {
        // Browse mode: recency-sorted, no keyword/vector scoring
        bm25Results = await this.browseModeQuery(location, CANDIDATE_POOL_SIZE);
      } else {
        // Hybrid mode: BM25 + KNN in parallel
        let queryVector: number[] = [];
        try {
          queryVector = await this.getQueryVector(query);
        } catch (error) {
          this.logger.warn(
            'Failed to get query vector, keyword-only mode',
            error,
          );
        }

        const [bm25, knn] = await Promise.all([
          this.executeBm25Query(query, location, CANDIDATE_POOL_SIZE),
          queryVector.length > 0
            ? this.executeKnnQuery(queryVector, location, CANDIDATE_POOL_SIZE)
            : Promise.resolve(
                new Map<
                  string,
                  { source: Record<string, unknown>; knnScore: number }
                >(),
              ),
        ]);
        bm25Results = bm25;
        knnResults = knn;
      }

      // Step 2: Merge and rank in application layer
      const ranked = this.mergeAndRank(
        bm25Results,
        knnResults,
        weights,
        debug ?? false,
      );

      // Step 3: Apply min_score filter (skip in browse mode)
      const filtered = query
        ? ranked.filter((r) => r.combinedScore >= MIN_COMBINED_SCORE)
        : ranked;

      // Step 4: Paginate
      const total = filtered.length;
      const page = filtered.slice(offset, offset + effectivePageSize);

      // Step 5: Build SearchHit[]
      const hits: SearchHit[] = page.map((item) => {
        const s = item.source;
        const hit: SearchHit = {
          id: item.id,
          title: s.title as string,
          company: s.company as string,
          description: s.description as string,
          location: s.location as string | undefined,
          source: s.source as string,
          url: s.url as string,
          postedAt: s.postedAt as Date,
          createdAt: s.createdAt as Date,
          updatedAt: s.updatedAt as Date | undefined,
          _score: item.combinedScore,
        };
        if (item.breakdown) {
          hit._scoreBreakdown = item.breakdown;
        }
        return hit;
      });

      // Debug logging
      if (debug) {
        this.logger.debug(
          `Search debug: query="${query}", location="${location}", ` +
            `bm25Candidates=${bm25Results.size}, knnCandidates=${knnResults.size}, ` +
            `merged=${ranked.length}, afterMinScore=${filtered.length}`,
        );
        for (const h of hits) {
          if (h._scoreBreakdown) {
            this.logger.debug(
              `  [${h.id}] kw=${h._scoreBreakdown.keywordScore.toFixed(3)} ` +
                `vec=${h._scoreBreakdown.vectorScore.toFixed(3)} ` +
                `fresh=${h._scoreBreakdown.freshnessScore.toFixed(3)} ` +
                `final=${h._scoreBreakdown.finalScore.toFixed(3)} - "${h.title}"`,
            );
          }
        }
      }

      // Step 6: Build nextPageToken
      let nextPageToken: string | null = null;
      const nextOffset = offset + effectivePageSize;
      if (nextOffset < total) {
        const cursor: PaginationCursor = {
          q: query,
          location,
          offset: nextOffset,
          pageSize: effectivePageSize,
        };
        nextPageToken = Buffer.from(JSON.stringify(cursor)).toString('base64');
      }

      return { hits, total, nextPageToken };
    } catch (error) {
      this.logger.error('Search failed', error);
      return { hits: [], total: 0, nextPageToken: null };
    }
  }

  // query vector with Redis caching

  private async getQueryVector(query: string): Promise<number[]> {
    const cached = await this.embeddingCache.get(query);
    if (cached) {
      this.logger.debug('Query embedding cache HIT');
      return cached;
    }

    const result = await this.embeddingsService.generateEmbedding(query);
    if (!result || result.dimensions !== EMBEDDING_DIMENSIONS) {
      return [];
    }

    // Fire-and-forget cache write
    this.embeddingCache.set(query, result.vector).catch(() => {});
    return result.vector;
  }

  // BM25 retrieval

  private async executeBm25Query(
    query: string,
    location: string | undefined,
    size: number,
  ): Promise<
    Map<string, { source: Record<string, unknown>; bm25Score: number }>
  > {
    const must: Record<string, unknown>[] = [
      {
        multi_match: {
          query,
          fields: ['title^3', 'company^2', 'description'],
          fuzziness: 'AUTO',
        },
      },
    ];

    const filter: Record<string, unknown>[] = [];
    if (location) {
      filter.push({
        match: { location: { query: location, fuzziness: 'AUTO' } },
      });
    }

    const boolQuery: Record<string, unknown> = { must };
    if (filter.length > 0) boolQuery.filter = filter;

    const result = await this.elasticsearchService.search({
      index: this.readAlias,
      size,
      query: { bool: boolQuery },
      _source: { excludes: ['embedding'] },
    });

    const map = new Map<
      string,
      { source: Record<string, unknown>; bm25Score: number }
    >();
    for (const hit of result.hits.hits) {
      map.set(hit._id!, {
        source: hit._source as Record<string, unknown>,
        bm25Score: hit._score ?? 0,
      });
    }
    return map;
  }

  // KNN retrieval (native HNSW ANN)

  private async executeKnnQuery(
    queryVector: number[],
    location: string | undefined,
    size: number,
  ): Promise<
    Map<string, { source: Record<string, unknown>; knnScore: number }>
  > {
    const knn: import('@elastic/elasticsearch').estypes.KnnSearch = {
      field: 'embedding',
      query_vector: queryVector,
      k: size,
      num_candidates: size * 2,
    };

    if (location) {
      knn.filter = {
        match: { location: { query: location, fuzziness: 'AUTO' } },
      };
    }

    const result = await this.elasticsearchService.search({
      index: this.readAlias,
      size,
      knn,
      _source: { excludes: ['embedding'] },
    });

    const map = new Map<
      string,
      { source: Record<string, unknown>; knnScore: number }
    >();
    for (const hit of result.hits.hits) {
      map.set(hit._id!, {
        source: hit._source as Record<string, unknown>,
        knnScore: hit._score ?? 0,
      });
    }
    return map;
  }

  // Browse mode (no query — recency sorted)

  private async browseModeQuery(
    location: string | undefined,
    size: number,
  ): Promise<
    Map<string, { source: Record<string, unknown>; bm25Score: number }>
  > {
    const filter: Record<string, unknown>[] = [];
    if (location) {
      filter.push({
        match: { location: { query: location, fuzziness: 'AUTO' } },
      });
    }

    const query = filter.length > 0 ? { bool: { filter } } : { match_all: {} };

    const result = await this.elasticsearchService.search({
      index: this.readAlias,
      size,
      query,
      sort: [{ postedAt: { order: 'desc' } }],
      _source: { excludes: ['embedding'] },
    });

    const map = new Map<
      string,
      { source: Record<string, unknown>; bm25Score: number }
    >();
    for (const hit of result.hits.hits) {
      map.set(hit._id!, {
        source: hit._source as Record<string, unknown>,
        bm25Score: 0,
      });
    }
    return map;
  }

  // Application-layer merge + ranking

  private mergeAndRank(
    bm25Results: Map<
      string,
      { source: Record<string, unknown>; bm25Score: number }
    >,
    knnResults: Map<
      string,
      { source: Record<string, unknown>; knnScore: number }
    >,
    weights: ScoringWeights,
    debug: boolean,
  ): Array<{
    id: string;
    source: Record<string, unknown>;
    combinedScore: number;
    breakdown?: ScoreBreakdown;
  }> {
    const allIds = new Set([...bm25Results.keys(), ...knnResults.keys()]);

    const scored: Array<{
      id: string;
      source: Record<string, unknown>;
      combinedScore: number;
      breakdown?: ScoreBreakdown;
    }> = [];

    for (const id of allIds) {
      const bm25Entry = bm25Results.get(id);
      const knnEntry = knnResults.get(id);
      const source = (bm25Entry?.source ?? knnEntry?.source)!;

      // BM25 normalized via saturation: score / (score + k)
      const rawBm25 = bm25Entry?.bm25Score ?? 0;
      const keywordScore = rawBm25 / (rawBm25 + weights.bm25k);

      // KNN score from ES is already in [0, 1] for cosine similarity
      const vectorScore = knnEntry?.knnScore ?? 0;

      // Freshness from postedAt
      const freshnessScore = this.computeFreshness(
        source.postedAt,
        weights.freshnessHalfLife,
      );

      const combinedScore =
        weights.keyword * keywordScore +
        weights.vector * vectorScore +
        weights.freshness * freshnessScore;

      const entry: (typeof scored)[number] = { id, source, combinedScore };

      if (debug) {
        entry.breakdown = {
          keywordScore,
          vectorScore,
          freshnessScore,
          finalScore: combinedScore,
        };
      }

      scored.push(entry);
    }

    // Sort descending by score, then by id for stability
    scored.sort((a, b) => {
      if (b.combinedScore !== a.combinedScore)
        return b.combinedScore - a.combinedScore;
      return a.id.localeCompare(b.id);
    });

    return scored;
  }

  private computeFreshness(postedAt: unknown, halfLife: number): number {
    if (!postedAt) return 0;
    const postedAtMs = new Date(postedAt as string).getTime();
    if (isNaN(postedAtMs)) return 0;
    const daysOld = (Date.now() - postedAtMs) / 86400000;
    return Math.exp(-daysOld / halfLife);
  }

  // Reindex triggers

  async triggerReindex(): Promise<void> {
    await this.reindexQueue.add(
      'check-missing-es-docs',
      {},
      {
        removeOnComplete: true,
      },
    );
    this.logger.log('Manual re-index job dispatched');
  }

  async triggerForceReindex(): Promise<void> {
    await this.reindexQueue.add(
      'force-reindex-all',
      {},
      {
        removeOnComplete: true,
      },
    );
    this.logger.log('Force re-index all job dispatched');
  }
}
