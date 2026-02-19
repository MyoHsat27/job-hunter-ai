import { Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { CrawlConfig, CrawlResult, ScrapedJob } from './crawler.interfaces';

// Common tech keywords for extraction
const TECH_KEYWORDS = [
  'javascript',
  'typescript',
  'python',
  'java',
  'go',
  'golang',
  'rust',
  'c++',
  'c#',
  'ruby',
  'php',
  'swift',
  'kotlin',
  'scala',
  'r',
  'react',
  'angular',
  'vue',
  'svelte',
  'next.js',
  'nextjs',
  'nuxt',
  'node.js',
  'nodejs',
  'express',
  'nestjs',
  'fastify',
  'django',
  'flask',
  'spring',
  'rails',
  'laravel',
  'aws',
  'azure',
  'gcp',
  'google cloud',
  'docker',
  'kubernetes',
  'k8s',
  'terraform',
  'ansible',
  'jenkins',
  'ci/cd',
  'github actions',
  'postgresql',
  'postgres',
  'mysql',
  'mongodb',
  'redis',
  'elasticsearch',
  'dynamodb',
  'cassandra',
  'sqlite',
  'graphql',
  'rest',
  'grpc',
  'websocket',
  'machine learning',
  'deep learning',
  'ai',
  'nlp',
  'computer vision',
  'pytorch',
  'tensorflow',
  'html',
  'css',
  'sass',
  'tailwind',
  'bootstrap',
  'git',
  'linux',
  'agile',
  'scrum',
  'microservices',
  'serverless',
];

export abstract class BaseCrawler {
  protected readonly logger: Logger;

  constructor(crawlerName: string) {
    this.logger = new Logger(crawlerName);
  }

  abstract crawl(config: CrawlConfig): Promise<CrawlResult>;

  /**
   * Generate a SHA-256 content hash from title + company + description
   * for deduplication purposes.
   */
  protected generateContentHash(
    title: string,
    company: string,
    description: string,
  ): string {
    const normalized = `${title.toLowerCase().trim()}|${company.toLowerCase().trim()}|${description.toLowerCase().trim().substring(0, 500)}`;
    return createHash('sha256').update(normalized).digest('hex');
  }

  /**
   * Extract technology keywords from job description text.
   */
  protected extractKeywords(text: string): string[] {
    const lowerText = text.toLowerCase();
    const found = new Set<string>();

    for (const keyword of TECH_KEYWORDS) {
      // Word-boundary match to avoid partial matches
      const regex = new RegExp(
        `\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
        'i',
      );
      if (regex.test(lowerText)) {
        found.add(keyword);
      }
    }

    return Array.from(found);
  }

  /**
   * Random delay between requests to avoid rate limiting.
   */
  protected delay(minMs: number = 1000, maxMs: number = 3000): Promise<void> {
    const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Clean and normalize text content from HTML.
   */
  protected cleanText(text: string): string {
    return text.replace(/\s+/g, ' ').replace(/\n+/g, '\n').trim();
  }

  /**
   * Build a result object with error handling.
   */
  protected buildResult(
    source: CrawlResult['source'],
    jobs: ScrapedJob[],
    errors: string[] = [],
  ): CrawlResult {
    return {
      source,
      jobs,
      totalFound: jobs.length,
      errors,
      crawledAt: new Date(),
    };
  }
}
