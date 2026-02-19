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
export class JobsDBCrawler extends BaseCrawler {
  constructor() {
    super(JobsDBCrawler.name);
  }

  async crawl(config: CrawlConfig): Promise<CrawlResult> {
    const jobs: ScrapedJob[] = [];
    const errors: string[] = [];
    const maxPages = config.maxPages ?? 3;

    this.logger.log(
      `Starting JobsDB crawl: keywords="${config.keywords}", location="${config.location ?? 'any'}", maxPages=${maxPages}`,
    );

    // Build URLs for each page
    const urls = Array.from({ length: maxPages }, (_, i) =>
      this.buildSearchUrl(config, i + 1),
    );

    const queueName = `jobsdb-${Date.now()}-${Math.random().toString(36).substring(7)}`;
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
        log.info(`Processing JobsDB page: ${request.url}`);

        await page
          .waitForSelector('[data-automation="jobList"]', {
            timeout: 15000,
          })
          .catch(() => {
            log.warning('Job results not found on JobsDB page');
            // log.info(await page.content());
          });

        await this.delay(1000, 2000);

        // Extract job cards using data-automation="normalJob"
        const jobCards = await page.$$('article[data-automation="normalJob"]');

        for (const card of jobCards) {
          try {
            const title = await card
              .$eval(
                '[data-automation="jobTitle"]',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const company = await card
              .$eval(
                '[data-automation="jobCompany"]',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const location = await card
              .$eval(
                '[data-automation="jobLocation"]',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => '');

            const salary = await card
              .$eval(
                '[data-automation="jobSalary"]',
                (el) => el.textContent?.trim() ?? '',
              )
              .catch(() => undefined);

            const jobUrl = await card
              .$eval(
                '[data-automation="jobTitle"]',
                (el) => (el as HTMLAnchorElement).href,
              )
              .catch(() => '');

            if (!title || !company) continue;

            const fullUrl = jobUrl.startsWith('http')
              ? jobUrl
              : `https://th.jobsdb.com${jobUrl}`;

            const sourceId = this.extractJobId(fullUrl);

            jobs.push({
              title: this.cleanText(title),
              company: this.cleanText(company),
              description: '',
              url: fullUrl.split('?')[0],
              location: this.cleanText(location),
              salary: salary ? this.cleanText(salary) : undefined,
              source: JobSource.JOBSDB,
              sourceId,
              keywords: [],
            });
          } catch (err) {
            this.logger.debug(
              `Failed to parse a JobsDB job card: ${String(err)}`,
            );
          }
        }

        log.info(`Extracted ${jobCards.length} job cards from JobsDB page`);
      },
      failedRequestHandler: ({ request, log }) => {
        log.error(`JobsDB request failed: ${request.url}`);
        errors.push(`Request failed: ${request.url}`);
      },
    });

    try {
      await crawler.run(urls);

      // Enrich with descriptions
      await this.enrichJobDescriptions(jobs, errors);
    } catch (err) {
      this.logger.error(`JobsDB crawl failed: ${String(err)}`);
      errors.push(`Crawl error: ${String(err)}`);
    } finally {
      await requestQueue.drop();
    }

    this.logger.log(
      `JobsDB crawl complete: ${jobs.length} jobs found, ${errors.length} errors`,
    );

    return this.buildResult(JobSource.JOBSDB, jobs, errors);
  }

  private buildSearchUrl(config: CrawlConfig, page: number = 1): string {
    const keyword = config.keywords.split(' ').join('-');
    let location = '';
    const params = new URLSearchParams({
      page: page.toString(),
    });
    if (config.location) {
      location = config.location.split(' ').join('-');
    }
    return `https://th.jobsdb.com/${keyword}-jobs/in-${location}/?${params.toString()}`;
  }

  private extractJobId(url: string): string | undefined {
    const match = url.match(/\/job\/(\d+)/);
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
        log.info(`Enriching JobsDB job: ${request.url}`);

        await this.delay(2000, 4000);

        // JobsDB job detail page description
        const description = await page
          .$eval(
            '[data-automation="jobAdDetails"], .z1s6m00 .content, [data-automation="jobDescription"]',
            (el) => el.textContent?.trim() ?? '',
          )
          .catch(() => '');

        const employmentType = await page
          .$eval(
            '[data-automation="job-detail-work-type"], .z1s6m00 dd',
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
        log.warning(`Failed to enrich JobsDB job: ${request.url}`);
        errors.push(`Enrichment failed: ${request.url}`);
      },
    });

    const urlsToEnrich = jobs.map((j) => j.url).filter(Boolean);

    if (urlsToEnrich.length > 0) {
      await detailCrawler.run(urlsToEnrich);
    }
  }
}
