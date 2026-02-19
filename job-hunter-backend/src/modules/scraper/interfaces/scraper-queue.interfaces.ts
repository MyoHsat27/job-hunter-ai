import { CrawlConfig, JobSource } from '../crawlers/crawler.interfaces.js';

export interface ScraperJobData {
  source: JobSource | 'ALL';
  config: CrawlConfig;
}

export interface ScraperJobResult {
  success: boolean;
  type: 'crawl-all' | 'crawl-source';
  source?: string;
}

export interface TriggerCrawlResponse {
  message: string;
  jobs: { source: JobSource; jobId: string | undefined }[];
  config: CrawlConfig;
}
