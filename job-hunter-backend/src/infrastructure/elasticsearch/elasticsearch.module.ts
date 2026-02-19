/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-call */
import { Module, OnModuleInit, Logger } from '@nestjs/common';
import {
  ElasticsearchModule as NestElasticsearchModule,
  ElasticsearchService,
} from '@nestjs/elasticsearch';
import { ConfigService, ConfigModule } from '@nestjs/config';

@Module({
  imports: [
    NestElasticsearchModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        node: configService.get<string>(
          'ELASTICSEARCH_NODE',
          'http://localhost:9200',
        ),
        auth: {
          username: configService.get<string>('ELASTICSEARCH_USERNAME', ''),
          password: configService.get<string>('ELASTICSEARCH_PASSWORD', ''),
        },
        maxRetries: 10,
        requestTimeout: 60000,
      }),
      inject: [ConfigService],
    }),
  ],
  exports: [NestElasticsearchModule],
})
export class ElasticsearchModule implements OnModuleInit {
  private readonly logger = new Logger(ElasticsearchModule.name);

  constructor(private readonly elasticsearchService: ElasticsearchService) {}

  async onModuleInit(): Promise<void> {
    try {
      const ping = await this.elasticsearchService.ping();
      if (ping) {
        this.logger.log('Successfully connected to Elasticsearch');
      } else {
        this.logger.error(
          'Failed to connect to Elasticsearch: Ping returned false',
        );
      }
    } catch (error) {
      this.logger.error('Failed to connect to Elasticsearch', error);
    }
  }
}
