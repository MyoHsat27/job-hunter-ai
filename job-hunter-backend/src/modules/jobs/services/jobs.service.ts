import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { createHash } from 'crypto';
import { Job } from '../entities/job.entity.js';
import { ScrapedJob } from '../../scraper/crawlers/crawler.interfaces.js';
import { VectorizeJobData } from '../interfaces/job-queue.interfaces.js';

@Injectable()
export class JobsService implements OnModuleInit {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    @InjectRepository(Job)
    private readonly jobsRepository: Repository<Job>,
    @InjectQueue('vectorization-queue')
    private readonly vectorizationQueue: Queue,
  ) {}

  async onModuleInit(): Promise<void> {
    const CRON_SCHEDULE = '*/30 * * * *';
    const JOB_ID = 'check-missing-embeddings-job';

    await this.removeRepeatableJob(JOB_ID);

    await this.vectorizationQueue.add(
      'check-missing-embeddings',
      {},
      {
        repeat: { pattern: CRON_SCHEDULE },
        jobId: JOB_ID,
      },
    );
    this.logger.log(
      `Scheduled check-missing-embeddings job with schedule: ${CRON_SCHEDULE}`,
    );
  }

  private async removeRepeatableJob(jobId: string): Promise<void> {
    const repeatableJobs = await this.vectorizationQueue.getRepeatableJobs();
    for (const job of repeatableJobs) {
      if (job.id === jobId) {
        await this.vectorizationQueue.removeRepeatableByKey(job.key);
      }
    }
  }

  async findByContentHash(hash: string): Promise<Job | null> {
    return this.jobsRepository.findOne({ where: { contentHash: hash } });
  }

  async findBySourceId(sourceId: string): Promise<Job | null> {
    return this.jobsRepository.findOne({ where: { sourceId } });
  }

  async saveScrapedJobs(scrapedJobs: ScrapedJob[]): Promise<void> {
    if (!scrapedJobs.length) return;

    this.logger.log(`Processing ${scrapedJobs.length} scraped jobs...`);
    let newCount = 0;
    let skipCount = 0;

    for (const scrapedJob of scrapedJobs) {
      try {
        if (scrapedJob.sourceId) {
          const existingBySource = await this.findBySourceId(
            scrapedJob.sourceId,
          );
          if (existingBySource) {
            skipCount++;
            continue;
          }
        }

        const contentHash = this.generateContentHash(scrapedJob);
        const duplicate = await this.findByContentHash(contentHash);
        if (duplicate) {
          skipCount++;
          continue;
        }

        const job = this.jobsRepository.create({
          ...scrapedJob,
          contentHash,
          postedAt: new Date(),
          scrapedAt: new Date(),
        });

        await this.jobsRepository.save(job);

        const vectorizeData: VectorizeJobData = {
          jobId: job.id,
          title: job.title,
          company: job.company,
          description: job.description,
        };

        await this.vectorizationQueue.add('vectorize-job', vectorizeData, {
          removeOnComplete: true,
          attempts: 3,
        });

        newCount++;
      } catch (error) {
        this.logger.error(`Failed to save job ${scrapedJob.url}`, error);
      }
    }

    this.logger.log(
      `Job processing finished. New: ${newCount}, Skipped: ${skipCount}`,
    );
  }

  async findAll(): Promise<Job[]> {
    return this.jobsRepository.find();
  }

  private generateContentHash(scrapedJob: ScrapedJob): string {
    const normalized = `${scrapedJob.title.toLowerCase().trim()}|${scrapedJob.company.toLowerCase().trim()}|${scrapedJob.description.toLowerCase().trim().substring(0, 500)}`;
    return createHash('sha256').update(normalized).digest('hex');
  }
}
