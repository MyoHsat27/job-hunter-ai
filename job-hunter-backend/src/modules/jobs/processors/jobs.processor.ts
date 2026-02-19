import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { JobsService } from '../services/jobs.service.js';
import {
  IndexingJobData,
  IndexingJobResult,
} from '../interfaces/job-queue.interfaces.js';

@Processor('indexing-queue')
export class JobsProcessor extends WorkerHost {
  private readonly logger = new Logger(JobsProcessor.name);

  constructor(private readonly jobsService: JobsService) {
    super();
  }

  async process(
    job: Job<IndexingJobData, IndexingJobResult, string>,
  ): Promise<IndexingJobResult> {
    this.logger.log(
      `Processing indexing job ${job.id} from source: ${job.data.source}`,
    );

    try {
      const { jobs } = job.data;
      if (!jobs || !Array.isArray(jobs) || jobs.length === 0) {
        this.logger.warn(`Job ${job.id} has no jobs to index`);
        return { success: true, indexedCount: 0 };
      }

      await this.jobsService.saveScrapedJobs(jobs);

      this.logger.log(`Successfully indexed jobs for ${job.id}`);
      return { success: true, indexedCount: jobs.length };
    } catch (error: unknown) {
      this.logger.error(`Failed to process indexing job ${job.id}`, error);
      throw error;
    }
  }
}
