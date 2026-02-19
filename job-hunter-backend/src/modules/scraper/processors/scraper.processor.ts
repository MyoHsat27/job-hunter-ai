import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { ScraperService } from '../services/scraper.service.js';
import {
  ScraperJobData,
  ScraperJobResult,
} from '../interfaces/scraper-queue.interfaces.js';

@Processor('scraper-queue')
export class ScraperProcessor extends WorkerHost {
  private readonly logger = new Logger(ScraperProcessor.name);

  constructor(private readonly scraperService: ScraperService) {
    super();
  }

  async process(
    job: Job<ScraperJobData, ScraperJobResult, string>,
  ): Promise<ScraperJobResult> {
    this.logger.log(
      `Processing scraper job ${job.id} for source: ${job.data.source}`,
    );

    const { source, config } = job.data;

    try {
      if (source === 'ALL') {
        await this.scraperService.crawlAll(config);
        return { success: true, type: 'crawl-all' };
      } else {
        await this.scraperService.crawlSource(source, config);
        return { success: true, type: 'crawl-source', source };
      }
    } catch (error) {
      this.logger.error(`Failed to process scraper job ${job.id}`, error);
      throw error;
    }
  }
}
