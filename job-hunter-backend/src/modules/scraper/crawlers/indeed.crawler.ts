import { Injectable } from '@nestjs/common';
import { PlaywrightCrawler, RequestQueue } from 'crawlee';
import { BaseCrawler } from './base.crawler';
import {
  CrawlConfig,
  CrawlResult,
  JobSource,
  ScrapedJob,
} from './crawler.interfaces';

@Injectable()
export class IndeedCrawler extends BaseCrawler {
  constructor() {
    super(IndeedCrawler.name);
  }

  async crawl(config: CrawlConfig): Promise<CrawlResult> {
    const jobs: ScrapedJob[] = [];
    const errors: string[] = [];
    const maxPages = config.maxPages ?? 3;

    this.logger.log(
      `Starting Indeed crawl: keywords="${config.keywords}", location="${config.location ?? 'any'}", maxPages=${maxPages}`,
    );

    const urls = Array.from({ length: maxPages }, (_, i) =>
      this.buildSearchUrl(config, i * 10),
    );

    const queueName = `indeed-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const requestQueue = await RequestQueue.open(queueName);

    const crawler = new PlaywrightCrawler({
      requestQueue,
      maxRequestsPerCrawl: maxPages + 50,
      maxConcurrency: 1,
      navigationTimeoutSecs: 60,
      requestHandlerTimeoutSecs: 120,
      launchContext: {
        launchOptions: {
          headless: true,
        },
      },
      requestHandler: async ({ page, request, log }) => {
        log.info(`Processing Indeed page: ${request.url}`);

        await page
          .waitForSelector('#mosaic-jobResults, .jobsearch-ResultsList', {
            timeout: 15000,
          })
          .catch(() => {
            log.warning('Job results not found on Indeed page');
          });

        await this.delay(1000, 2000);

        const jobCards = await page.$$(
          '.job_seen_beacon, .resultContent, .tapItem',
        );

        for (const card of jobCards) {
          try {
            const title = await card
              .$eval(
                '.jobTitle, h2.jobTitle span, .jcs-JobTitle',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const company = await card
              .$eval(
                '[data-testid="company-name"], .companyName',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const location = await card
              .$eval(
                '[data-testid="text-location"], .companyLocation',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const salary = await card
              .$eval(
                '.salary-snippet-container, .metadata.salary-snippet-container',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => undefined);

            const jobUrl = await card
              .$eval(
                'a.jcs-JobTitle, .jobTitle a',
                (el) => (el as HTMLAnchorElement).href,
              )
              .catch(() => '');

            if (!title || !company) continue;

            const fullUrl = jobUrl.startsWith('http')
              ? jobUrl.split('&')[0]
              : `https://www.indeed.com${jobUrl}`.split('&')[0];

            // Extract job key/id from URL
            const sourceId = this.extractJobId(fullUrl);

            jobs.push({
              title: this.cleanText(title),
              company: this.cleanText(company),
              description: '',
              url: fullUrl,
              location: this.cleanText(location),
              salary: salary ? this.cleanText(salary) : undefined,
              source: JobSource.INDEED,
              sourceId,
              keywords: [],
            });
          } catch (err) {
            this.logger.debug(
              `Failed to parse an Indeed job card: ${String(err)}`,
            );
          }
        }

        log.info(`Extracted ${jobCards.length} job cards from Indeed page`);
      },
      failedRequestHandler: ({ request, log }) => {
        log.error(`Indeed request failed: ${request.url}`);
        errors.push(`Request failed: ${request.url}`);
      },
    });

    try {
      await crawler.run(urls);

      await this.enrichJobDescriptions(jobs, errors);
    } catch (err) {
      this.logger.error(`Indeed crawl failed: ${String(err)}`);
      errors.push(`Crawl error: ${String(err)}`);
    } finally {
      await requestQueue.drop();
    }

    this.logger.log(
      `Indeed crawl complete: ${jobs.length} jobs found, ${errors.length} errors`,
    );

    return this.buildResult(JobSource.INDEED, jobs, errors);
  }

  private buildSearchUrl(config: CrawlConfig, start: number = 0): string {
    const params = new URLSearchParams({
      q: config.keywords,
      start: start.toString(),
    });
    if (config.location) {
      params.set('l', config.location);
    }
    return `https://www.indeed.com/jobs?${params.toString()}`;
  }

  private extractJobId(url: string): string | undefined {
    const match = url.match(/jk=([^&]+)/);
    return match?.[1];
  }

  private async enrichJobDescriptions(
    jobs: ScrapedJob[],
    errors: string[],
  ): Promise<void> {
    const detailCrawler = new PlaywrightCrawler({
      maxConcurrency: 1,
      navigationTimeoutSecs: 30,
      requestHandlerTimeoutSecs: 60,
      launchContext: {
        launchOptions: { headless: true },
      },
      requestHandler: async ({ page, request, log }) => {
        log.info(`Enriching Indeed job: ${request.url}`);

        await this.delay(2000, 4000);

        const description = await page
          .$eval(
            '#jobDescriptionText, .jobsearch-jobDescriptionText',
            (el) => el.textContent?.trim() ?? '',
          )
          .catch(() => '');

        const employmentType = await page
          .$eval(
            '.jobsearch-JobMetadataHeader-item',
            (el) => el.textContent?.trim() ?? '',
          )
          .catch(() => '');

        const job = jobs.find(
          (j) =>
            request.url.includes(j.sourceId ?? '__none__') ||
            j.url === request.url,
        );
        if (job) {
          job.description = this.cleanText(description);
          job.employmentType = employmentType || undefined;
          job.keywords = this.extractKeywords(description);
        }
      },
      failedRequestHandler: ({ request, log }) => {
        log.warning(`Failed to enrich Indeed job: ${request.url}`);
        errors.push(`Enrichment failed: ${request.url}`);
      },
    });

    const urlsToEnrich = jobs.map((j) => j.url).filter(Boolean);

    if (urlsToEnrich.length > 0) {
      await detailCrawler.run(urlsToEnrich);
    }
  }
}
