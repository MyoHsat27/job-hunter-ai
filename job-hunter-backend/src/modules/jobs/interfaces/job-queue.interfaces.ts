import { ScrapedJob } from '../../scraper/crawlers/crawler.interfaces.js';

export interface VectorizeJobData {
  jobId: string;
  title?: string;
  company?: string;
  description?: string;
}

export interface IndexingJobData {
  jobs: ScrapedJob[];
  source: string;
}

export interface IndexingJobResult {
  success: boolean;
  indexedCount: number;
}
