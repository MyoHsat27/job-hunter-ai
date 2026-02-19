import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { TriggerScraperDto } from '../dto/trigger-scraper.dto.js';
import { JobSource } from '../../jobs/entities/job.entity.js';
import { CrawlConfig } from '../crawlers/crawler.interfaces.js';
import {
  ScraperJobData,
  TriggerCrawlResponse,
} from '../interfaces/scraper-queue.interfaces.js';

@ApiTags('Scraper')
@Controller('scraper')
export class ScraperController {
  constructor(
    @InjectQueue('scraper-queue') private readonly scraperQueue: Queue,
  ) {}

  @Post('trigger')
  @ApiOperation({ summary: 'Trigger a manual crawl' })
  @ApiResponse({ status: 202, description: 'Crawl triggered successfully' })
  async triggerCrawl(
    @Body() body: TriggerScraperDto,
  ): Promise<TriggerCrawlResponse> {
    const config: CrawlConfig = {
      keywords: body.keywords ?? 'software engineer',
      location: body.location ?? 'Bangkok',
      maxPages: 5,
    };

    const sources = body.sources ?? [
      JobSource.LINKEDIN,
      JobSource.INDEED,
      JobSource.JOBSDB,
    ];

    const jobs: TriggerCrawlResponse['jobs'] = [];

    for (const source of sources) {
      const jobData: ScraperJobData = { source, config };
      const job = await this.scraperQueue.add('manual-crawl', jobData);
      jobs.push({ source, jobId: job.id });
    }

    return {
      message: 'Crawl jobs dispatched to queue',
      jobs,
      config,
    };
  }
}
