import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OllamaEmbeddings } from '@langchain/ollama';
import {
  EmbeddingVector,
  JobEmbeddingData,
} from './interfaces/embedding.interfaces.js';

@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);
  private readonly embeddings: OllamaEmbeddings;

  constructor(private readonly configService: ConfigService) {
    const ollamaEmbeddingModel = this.configService.get<string>(
      'OLLAMA_EMBEDDING_MODEL',
      'nomic-embed-text',
    );
    const ollamaBaseUrl = this.configService.get<string>(
      'OLLAMA_BASE_URL',
      'http://localhost:11434',
    );

    this.embeddings = new OllamaEmbeddings({
      baseUrl: ollamaBaseUrl,
      model: ollamaEmbeddingModel,
    });
  }

  async generateEmbedding(text: string): Promise<EmbeddingVector | null> {
    try {
      const cleanedText = text.replace(/\s+/g, ' ').trim();
      if (!cleanedText) return null;

      const vector = await this.embeddings.embedQuery(cleanedText);
      return { vector, dimensions: vector.length };
    } catch (error) {
      this.logger.error(`Failed to generate embedding: ${String(error)}`);
      return null;
    }
  }

  buildJobText(data: JobEmbeddingData): string {
    return `Title: ${data.title}\nCompany: ${data.company}\nDescription: ${data.description}`;
  }

  serializeVector(vector: number[]): string {
    return `[${vector.join(',')}]`;
  }

  deserializeVector(input: string | number[]): number[] | null {
    const parsed: unknown = Array.isArray(input)
      ? input
      : this.parseJson(input);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      this.logger.warn(
        `Deserialization failed: not an array (type: ${typeof input})`,
      );
      return null;
    }
    if (!parsed.every((v) => typeof v === 'number')) {
      this.logger.warn('Deserialization failed: array contains non-numbers');
      return null;
    }
    return parsed;
  }

  private parseJson(value: string): unknown {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
}
