import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job as JobEntity } from '../../jobs/entities/job.entity.js';
import { SearchService } from '../services/search.service.js';
import { ReindexResult } from '../interfaces/search.interfaces.js';

@Processor('reindex-queue')
export class ReindexProcessor extends WorkerHost {
  private readonly logger = new Logger(ReindexProcessor.name);
  private static readonly BATCH_SIZE = 100;

  constructor(
    private readonly searchService: SearchService,
    @InjectRepository(JobEntity)
    private readonly jobsRepository: Repository<JobEntity>,
  ) {
    super();
  }

  async process(job: Job<unknown>): Promise<void> {
    switch (job.name) {
      case 'check-missing-es-docs':
        await this.handleCheckMissingEsDocs();
        break;
      case 'reindex-stale-docs':
        await this.handleReindexStaleDocs();
        break;
      case 'force-reindex-all':
        await this.handleForceReindexAll();
        break;
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async handleCheckMissingEsDocs(): Promise<void> {
    this.logger.log('Checking for jobs missing from Elasticsearch...');
    try {
      const jobs = await this.jobsRepository
        .createQueryBuilder('job')
        .where('job.esIndexedAt IS NULL')
        .andWhere('job.embedding IS NOT NULL')
        .orderBy('job.postedAt', 'DESC')
        .take(ReindexProcessor.BATCH_SIZE)
        .getMany();

      this.logger.log(`Found ${jobs.length} jobs missing from ES index.`);
      const result = await this.reindexBatch(jobs);
      this.logger.log(
        `Re-indexed ${result.processed} jobs, ${result.failed} failed.`,
      );
    } catch (error) {
      this.logger.error('Failed to check missing ES docs', error);
    }
  }

  private async handleReindexStaleDocs(): Promise<void> {
    this.logger.log('Checking for stale Elasticsearch documents...');
    try {
      const jobs = await this.jobsRepository
        .createQueryBuilder('job')
        .where('job.esIndexedAt IS NOT NULL')
        .andWhere('job.updatedAt > job.esIndexedAt')
        .orderBy('job.updatedAt', 'DESC')
        .take(ReindexProcessor.BATCH_SIZE)
        .getMany();

      this.logger.log(`Found ${jobs.length} stale ES documents.`);
      const result = await this.reindexBatch(jobs);
      this.logger.log(
        `Re-indexed ${result.processed} stale docs, ${result.failed} failed.`,
      );
    } catch (error) {
      this.logger.error('Failed to check stale ES docs', error);
    }
  }

  private async handleForceReindexAll(): Promise<void> {
    this.logger.log('Force re-indexing all jobs...');
    let offset = 0;
    let totalProcessed = 0;
    let totalFailed = 0;

    while (true) {
      const jobs = await this.jobsRepository
        .createQueryBuilder('job')
        .orderBy('job.postedAt', 'DESC')
        .skip(offset)
        .take(ReindexProcessor.BATCH_SIZE)
        .getMany();

      if (jobs.length === 0) break;

      const result = await this.reindexBatch(jobs);
      totalProcessed += result.processed;
      totalFailed += result.failed;
      offset += jobs.length;
    }

    this.logger.log(
      `Force re-index complete: ${totalProcessed} processed, ${totalFailed} failed`,
    );
  }

  private async reindexBatch(jobs: JobEntity[]): Promise<ReindexResult> {
    let processed = 0;
    let failed = 0;

    for (const jobEntity of jobs) {
      try {
        await this.searchService.indexJob(jobEntity);
        await this.jobsRepository.update(jobEntity.id, {
          esIndexedAt: new Date(),
        });
        processed++;
      } catch (error) {
        this.logger.error(`Failed to re-index job ${jobEntity.id}`, error);
        failed++;
      }
    }

    return { processed, failed };
  }
}
