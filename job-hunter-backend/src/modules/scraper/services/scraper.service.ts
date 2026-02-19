import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { LinkedInCrawler } from '../crawlers/linkedin.crawler.js';
import { IndeedCrawler } from '../crawlers/indeed.crawler.js';
import { JobsDBCrawler } from '../crawlers/jobsdb.crawler.js';
import {
  CrawlConfig,
  CrawlResult,
  JobSource,
} from '../crawlers/crawler.interfaces.js';
import { IndexingJobData } from '../../jobs/interfaces/job-queue.interfaces.js';
import { ScraperJobData } from '../interfaces/scraper-queue.interfaces.js';

@Injectable()
export class ScraperService implements OnModuleInit {
  private readonly logger = new Logger(ScraperService.name);

  constructor(
    @InjectQueue('indexing-queue') private readonly indexingQueue: Queue,
    @InjectQueue('scraper-queue') private readonly scraperQueue: Queue,
    private readonly linkedInCrawler: LinkedInCrawler,
    private readonly indeedCrawler: IndeedCrawler,
    private readonly jobsDbCrawler: JobsDBCrawler,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.scheduleCrawls();
  }

  private async scheduleCrawls(): Promise<void> {
    const CRON_SCHEDULE = '0 */5 * * *';
    const JOB_ID = 'scheduled-crawl-all-job';

    const repeatableJobs = await this.scraperQueue.getRepeatableJobs();
    for (const job of repeatableJobs) {
      if (job.id === JOB_ID) {
        await this.scraperQueue.removeRepeatableByKey(job.key);
      }
    }

    const jobData: ScraperJobData = {
      source: 'ALL',
      config: {
        keywords: 'software engineer',
        location: 'Bangkok',
        maxPages: 5,
      },
    };

    await this.scraperQueue.add('scheduled-crawl-all', jobData, {
      repeat: { pattern: CRON_SCHEDULE },
      jobId: JOB_ID,
    });

    this.logger.log(`Scheduled crawl-all job with schedule: ${CRON_SCHEDULE}`);
  }

  async crawlAll(config: CrawlConfig): Promise<CrawlResult[]> {
    this.logger.log('Starting crawl for all sources...');

    const results = await Promise.allSettled([
      this.crawlSource(JobSource.LINKEDIN, config),
      this.crawlSource(JobSource.INDEED, config),
      this.crawlSource(JobSource.JOBSDB, config),
    ]);

    return results
      .filter(
        (r): r is PromiseFulfilledResult<CrawlResult> =>
          r.status === 'fulfilled',
      )
      .map((r) => r.value);
  }

  async crawlSource(
    source: JobSource,
    config: CrawlConfig,
  ): Promise<CrawlResult> {
    try {
      let result: CrawlResult;

      switch (source) {
        case JobSource.LINKEDIN:
          result = await this.linkedInCrawler.crawl(config);
          break;
        case JobSource.INDEED:
          result = await this.indeedCrawler.crawl(config);
          break;
        case JobSource.JOBSDB:
          result = await this.jobsDbCrawler.crawl(config);
          break;
        default:
          throw new Error(`Unknown job source: ${String(source)}`);
      }

      if (result.jobs.length > 0) {
        const indexData: IndexingJobData = {
          jobs: result.jobs,
          source,
        };
        await this.indexingQueue.add('index-jobs', indexData);
        this.logger.log(
          `Dispatched ${result.jobs.length} jobs from ${source} to indexing queue`,
        );
      }

      return result;
    } catch (error) {
      this.logger.error(`Failed to crawl source ${source}`, error);
      return {
        source,
        jobs: [],
        totalFound: 0,
        errors: [String(error)],
        crawledAt: new Date(),
      };
    }
  }
}
