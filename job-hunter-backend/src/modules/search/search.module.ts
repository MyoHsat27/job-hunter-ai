import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { SearchService } from './services/search.service.js';
import { SearchController } from './controllers/search.controller.js';
import { ReindexProcessor } from './processors/reindex.processor.js';
import { ElasticsearchModule } from '../../infrastructure/elasticsearch/elasticsearch.module.js';
import { EmbeddingsModule } from '../embeddings/embeddings.module.js';
import { Job } from '../jobs/entities/job.entity.js';
import { EmbeddingCacheService } from '../../infrastructure/cache/embedding-cache.service.js';

@Module({
  imports: [
    ElasticsearchModule,
    EmbeddingsModule,
    TypeOrmModule.forFeature([Job]),
    BullModule.registerQueue({ name: 'reindex-queue' }),
    BullBoardModule.forFeature({
      name: 'reindex-queue',
      adapter: BullMQAdapter,
    }),
  ],
  controllers: [SearchController],
  providers: [SearchService, ReindexProcessor, EmbeddingCacheService],
  exports: [SearchService],
})
export class SearchModule {}
