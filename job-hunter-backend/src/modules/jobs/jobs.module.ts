import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { Job } from './entities/job.entity.js';
import { JobsProcessor } from './processors/jobs.processor.js';
import { VectorizationProcessor } from './processors/vectorization.processor.js';
import { JobsService } from './services/jobs.service.js';
import { SearchModule } from '../search/search.module.js';
import { EmbeddingsModule } from '../embeddings/embeddings.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Job]),
    BullModule.registerQueue({ name: 'indexing-queue' }),
    BullBoardModule.forFeature({
      name: 'indexing-queue',
      adapter: BullMQAdapter,
    }),
    BullModule.registerQueue({ name: 'vectorization-queue' }),
    BullBoardModule.forFeature({
      name: 'vectorization-queue',
      adapter: BullMQAdapter,
    }),
    SearchModule,
    EmbeddingsModule,
  ],
  providers: [JobsProcessor, JobsService, VectorizationProcessor],
  exports: [TypeOrmModule, JobsService, BullModule],
})
export class JobsModule {}
