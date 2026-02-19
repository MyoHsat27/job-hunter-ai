import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job as JobEntity } from '../entities/job.entity.js';
import { EmbeddingsService } from '../../embeddings/embeddings.service.js';
import { SearchService } from '../../search/services/search.service.js';
import { VectorizeJobData } from '../interfaces/job-queue.interfaces.js';

@Processor('vectorization-queue')
export class VectorizationProcessor extends WorkerHost {
  private readonly logger = new Logger(VectorizationProcessor.name);

  constructor(
    private readonly embeddingsService: EmbeddingsService,
    private readonly searchService: SearchService,
    @InjectRepository(JobEntity)
    private readonly jobsRepository: Repository<JobEntity>,
    @InjectQueue('vectorization-queue')
    private readonly vectorizationQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<unknown>): Promise<void> {
    switch (job.name) {
      case 'vectorize-job':
        await this.handleVectorizeJob(job.data as VectorizeJobData);
        break;
      case 'check-missing-embeddings':
        await this.handleCheckMissingEmbeddings();
        break;
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async handleVectorizeJob(data: VectorizeJobData): Promise<void> {
    const { jobId, title, company, description } = data;
    this.logger.log(`Processing vectorization for job ${jobId}`);

    try {
      const textToEmbed =
        title && company && description
          ? this.embeddingsService.buildJobText({ title, company, description })
          : await this.getJobTextFromDb(jobId);

      if (!textToEmbed) return;

      const embeddingResult =
        await this.embeddingsService.generateEmbedding(textToEmbed);
      if (!embeddingResult) {
        this.logger.warn(`Failed to generate embedding for job ${jobId}`);
        return;
      }

      const serialized = this.embeddingsService.serializeVector(
        embeddingResult.vector,
      );
      await this.jobsRepository.update(jobId, { embedding: serialized });
      this.logger.log(`Embedding saved for job ${jobId}`);

      const updatedJob = await this.jobsRepository.findOne({
        where: { id: jobId },
      });
      if (updatedJob) {
        await this.searchService.indexJob(updatedJob);
        await this.jobsRepository.update(jobId, { esIndexedAt: new Date() });
        this.logger.log(`Indexed job ${jobId} to Elasticsearch with embedding`);
      }
    } catch (error) {
      this.logger.error(`Failed to vectorize job ${jobId}`, error);
      throw error;
    }
  }

  private async getJobTextFromDb(jobId: string): Promise<string | null> {
    const job = await this.jobsRepository.findOne({ where: { id: jobId } });
    if (!job) {
      this.logger.warn(`Job ${jobId} not found for vectorization`);
      return null;
    }
    if (job.embedding) {
      this.logger.log(`Job ${jobId} already has embedding, skipping.`);
      return null;
    }
    return this.embeddingsService.buildJobText({
      title: job.title,
      company: job.company,
      description: job.description,
    });
  }

  private async handleCheckMissingEmbeddings(): Promise<void> {
    this.logger.log('Checking for jobs with missing embeddings...');
    try {
      const jobs = await this.jobsRepository
        .createQueryBuilder('job')
        .where('job.embedding IS NULL')
        .take(100)
        .getMany();

      this.logger.log(`Found ${jobs.length} jobs pending vectorization.`);

      if (jobs.length > 0) {
        const jobsData = jobs.map((job) => ({
          name: 'vectorize-job',
          data: {
            jobId: job.id,
            title: job.title,
            company: job.company,
            description: job.description,
          } satisfies VectorizeJobData,
          opts: {
            removeOnComplete: true,
            attempts: 3,
          },
        }));

        await this.vectorizationQueue.addBulk(jobsData);
        this.logger.log(
          `Dispatched ${jobs.length} jobs to vectorization queue.`,
        );
      }
    } catch (error) {
      this.logger.error('Failed to check missing embeddings', error);
    }
  }
}
