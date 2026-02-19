import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ScraperService } from './services/scraper.service.js';
import { ScraperProcessor } from './processors/scraper.processor.js';
import { ScraperController } from './controllers/scraper.controller.js';
import { LinkedInCrawler } from './crawlers/linkedin.crawler.js';
import { IndeedCrawler } from './crawlers/indeed.crawler.js';
import { JobsDBCrawler } from './crawlers/jobsdb.crawler.js';
import { JobsModule } from '../jobs/jobs.module.js';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'scraper-queue' }),
    BullBoardModule.forFeature({
      name: 'scraper-queue',
      adapter: BullMQAdapter,
    }),
    JobsModule,
  ],
  controllers: [ScraperController],
  providers: [
    ScraperService,
    ScraperProcessor,
    LinkedInCrawler,
    IndeedCrawler,
    JobsDBCrawler,
  ],
  exports: [ScraperService],
})
export class ScraperModule {}
