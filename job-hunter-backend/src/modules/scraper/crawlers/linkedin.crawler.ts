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
export class LinkedInCrawler extends BaseCrawler {
  constructor() {
    super(LinkedInCrawler.name);
  }

  async crawl(config: CrawlConfig): Promise<CrawlResult> {
    const jobs: ScrapedJob[] = [];
    const errors: string[] = [];
    const maxPages = config.maxPages ?? 3;

    this.logger.log(
      `Starting LinkedIn crawl: keywords="${config.keywords}", location="${config.location ?? 'any'}", maxPages=${maxPages}`,
    );

    const searchUrl = this.buildSearchUrl(config);

    const queueName = `linkedin-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    const requestQueue = await RequestQueue.open(queueName);

    const crawler = new PlaywrightCrawler({
      requestQueue,
      maxRequestsPerCrawl: maxPages * 25, // ~25 jobs per page
      maxConcurrency: 1,
      navigationTimeoutSecs: 60,
      requestHandlerTimeoutSecs: 120,
      launchContext: {
        launchOptions: {
          headless: true,
        },
      },
      requestHandler: async ({ page, request, log }) => {
        log.info(`Processing LinkedIn page: ${request.url}`);

        // Wait for job listing cards to load
        // LinkedIn has multiple layouts (classic search vs scaffold)
        await page
          .waitForSelector(
            'ul.jobs-search__results-list, .scaffold-layout__list-container',
            {
              timeout: 15000,
            },
          )
          .catch(() => {
            log.warning(
              'Job results list not found, trying alternative selector',
            );
          });

        // Scroll down to load more jobs (LinkedIn lazy loads)
        for (let i = 0; i < 3; i++) {
          await page.evaluate(() => window.scrollBy(0, 1000));
          await this.delay(800, 1500);
        }

        // Extract job cards - support both public search and logged-in/scaffold layouts
        let jobCards = await page.$$('ul.jobs-search__results-list li');
        if (jobCards.length === 0) {
          jobCards = await page.$$(
            '.scaffold-layout__list-container li, .job-card-container',
          );
        }

        for (const card of jobCards) {
          try {
            const title = await card
              .$eval(
                '.base-search-card__title, .job-card-list__title',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const company = await card
              .$eval(
                '.base-search-card__subtitle, .job-card-container__company-name',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const location = await card
              .$eval(
                '.job-search-card__location, .job-card-container__metadata-item',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const jobUrl = await card
              .$eval(
                'a.base-card__full-link, a.job-card-list__title',
                (el) => (el as HTMLAnchorElement).href,
              )
              .catch(() => '');

            if (!title || !company || !jobUrl) continue;

            // Extract sourceId from URL
            const sourceId = this.extractJobId(jobUrl);

            jobs.push({
              title: this.cleanText(title),
              company: this.cleanText(company),
              description: '', // Will be enriched if we visit the detail page
              url: jobUrl.split('?')[0], // Clean URL
              location: this.cleanText(location),
              source: JobSource.LINKEDIN,
              sourceId,
              keywords: [],
            });
          } catch (err) {
            this.logger.debug(
              `Failed to parse a LinkedIn job card: ${String(err)}`,
            );
          }
        }

        log.info(`Extracted ${jobCards.length} job cards from LinkedIn page`);
      },
      failedRequestHandler: ({ request, log }) => {
        log.error(`LinkedIn request failed: ${request.url}`);
        errors.push(`Request failed: ${request.url}`);
      },
    });

    try {
      await crawler.run([searchUrl]);

      await this.enrichJobDescriptions(jobs, errors);
    } catch (err) {
      this.logger.error(`LinkedIn crawl failed: ${String(err)}`);
      errors.push(`Crawl error: ${String(err)}`);
    } finally {
      await requestQueue.drop();
    }

    this.logger.log(
      `LinkedIn crawl complete: ${jobs.length} jobs found, ${errors.length} errors`,
    );

    return this.buildResult(JobSource.LINKEDIN, jobs, errors);
  }

  private buildSearchUrl(config: CrawlConfig): string {
    const params = new URLSearchParams({
      keywords: config.keywords,
    });
    if (config.location) {
      params.set('location', config.location);
    }
    return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
  }

  private extractJobId(url: string): string | undefined {
    const match = url.match(/\/view\/([^/?]+)/);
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
        log.info(`Enriching LinkedIn job: ${request.url}`);

        await page.click('.show-more-less-html__button--more').catch(() => {});

        await this.delay(2000, 4000);

        const description = await page
          .$eval(
            '.show-more-less-html__markup, .description__text, .core-section-container__content, #job-details',
            (el) => el.textContent?.trim() ?? '',
          )
          .catch(() => '');

        const employmentType = await page
          .$eval(
            '.description__job-criteria-list li:first-child .description__job-criteria-text',
            (el) => el.textContent?.trim() ?? '',
          )
          .catch(() => '');

        const job = jobs.find(
          (j) =>
            request.url.includes(j.url) ||
            j.url.includes(request.url.split('?')[0]),
        );
        if (job) {
          job.description = this.cleanText(description);
          job.employmentType = employmentType || undefined;
          job.keywords = this.extractKeywords(description);
        }
      },
      failedRequestHandler: ({ request, log }) => {
        log.warning(`Failed to enrich job: ${request.url}`);
        errors.push(`Enrichment failed: ${request.url}`);
      },
    });

    const urlsToEnrich = jobs.map((j) => j.url).filter(Boolean);

    if (urlsToEnrich.length > 0) {
      await detailCrawler.run(urlsToEnrich);
    }
  }
}
