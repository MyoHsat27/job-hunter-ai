import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as Joi from 'joi';
import { DatabaseModule } from './database/database.module';
import { QueueModule } from './queue/queue.module';
import { ElasticsearchModule } from './elasticsearch/elasticsearch.module';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        PORT: Joi.number().default(3000),
        DATABASE_URL: Joi.string().required(),
        JWT_SECRET: Joi.string().required(),
        OLLAMA_MODEL: Joi.string().default('llama3.2'),
        OLLAMA_EMBEDDING_MODEL: Joi.string().default('nomic-embed-text'),
        REDIS_HOST: Joi.string().default('localhost'),
        REDIS_PORT: Joi.number().default(6379),
        ELASTICSEARCH_NODE: Joi.string().default('http://localhost:9200'),
        ELASTICSEARCH_USERNAME: Joi.string().allow('').default(''),
        ELASTICSEARCH_PASSWORD: Joi.string().allow('').default(''),
        EMBEDDING_CACHE_TTL_SECONDS: Joi.number().default(86400),
      }),
    }),
    DatabaseModule,
    QueueModule,
    ElasticsearchModule,
  ],
  exports: [DatabaseModule, QueueModule, ElasticsearchModule],
})
export class InfrastructureModule {}
