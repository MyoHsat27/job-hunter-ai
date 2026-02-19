import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import * as crypto from 'crypto';

@Injectable()
export class EmbeddingCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(EmbeddingCacheService.name);
  private readonly redis: Redis;
  private readonly ttlSeconds: number;

  constructor(private readonly configService: ConfigService) {
    this.redis = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      keyPrefix: 'emb:',
      lazyConnect: true,
    });
    this.ttlSeconds = this.configService.get<number>(
      'EMBEDDING_CACHE_TTL_SECONDS',
      86400,
    );
    this.redis.connect().catch((err) => {
      this.logger.error('Redis connection failed for embedding cache', err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }

  private hashKey(text: string): string {
    return crypto
      .createHash('sha256')
      .update(text.trim().toLowerCase())
      .digest('hex');
  }

  async get(queryText: string): Promise<number[] | null> {
    try {
      const raw = await this.redis.get(this.hashKey(queryText));
      if (!raw) return null;
      return JSON.parse(raw) as number[];
    } catch (err) {
      this.logger.warn('Embedding cache read failed', err);
      return null;
    }
  }

  async set(queryText: string, vector: number[]): Promise<void> {
    try {
      await this.redis.set(
        this.hashKey(queryText),
        JSON.stringify(vector),
        'EX',
        this.ttlSeconds,
      );
    } catch (err) {
      this.logger.warn('Embedding cache write failed', err);
    }
  }
}
