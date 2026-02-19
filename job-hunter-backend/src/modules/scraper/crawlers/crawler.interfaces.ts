import { JobSource } from '../../jobs/entities/job.entity';

export { JobSource };

export interface CrawlConfig {
  keywords: string;
  location?: string;
  maxPages?: number;
}

export interface ScrapedJob {
  title: string;
  company: string;
  description: string;
  url: string;
  location?: string;
  salary?: string;
  employmentType?: string;
  source: JobSource;
  sourceId?: string;
  keywords?: string[];
}

export interface CrawlResult {
  source: JobSource;
  jobs: ScrapedJob[];
  totalFound: number;
  errors: string[];
  crawledAt: Date;
}
