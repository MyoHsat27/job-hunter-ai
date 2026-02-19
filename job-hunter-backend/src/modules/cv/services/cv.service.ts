import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatOllama } from '@langchain/ollama';
import { OllamaEmbeddings } from '@langchain/ollama';
import { StructuredOutputParser } from '@langchain/core/output_parsers';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { encodingForModel } from 'js-tiktoken';
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-unsafe-assignment
const pdf = require('pdf-parse');
import { UserProfile } from '../../users/entities/user-profile.entity';
import { UserExperience } from '../../users/entities/user-experience.entity';
import { UserCvChunk } from '../../users/entities/user-cv-chunk.entity';

export interface Experience {
  position: string;
  company: string;
  startDate?: string | null;
  endDate?: string | null;
  description?: string | null;
}

export interface ExtractedData {
  name?: string;
  description?: string;
  title?: string;
  experiences?: Experience[];
}

interface Runnable {
  invoke(input: any): Promise<{ content: any }>;
}

interface PdfParseResult {
  numpages: number;
  numrender: number;
  info: any;
  metadata: any;
  text: string;
  version: string;
}

@Injectable()
export class CvService {
  private readonly logger = new Logger(CvService.name);
  private llm: ChatOllama;
  private embeddings: OllamaEmbeddings;

  constructor(
    @InjectRepository(UserProfile)
    private profilesRepository: Repository<UserProfile>,
    @InjectRepository(UserExperience)
    private experienceRepository: Repository<UserExperience>,
    @InjectRepository(UserCvChunk)
    private cvChunkRepository: Repository<UserCvChunk>,
    private configService: ConfigService,
  ) {
    const ollamaModel = this.configService.get<string>(
      'OLLAMA_MODEL',
      'llama3.2',
    );
    const ollamaEmbeddingModel = this.configService.get<string>(
      'OLLAMA_EMBEDDING_MODEL',
      'nomic-embed-text',
    );

    this.llm = new ChatOllama({
      baseUrl: 'http://localhost:11434',
      model: ollamaModel,
      temperature: 0,
    });
    this.embeddings = new OllamaEmbeddings({
      baseUrl: 'http://localhost:11434',
      model: ollamaEmbeddingModel,
    });
  }

  async processCv(file: Express.Multer.File, userId: string) {
    this.logger.log(`Processing CV for user ${userId}`);

    const text = await this.extractTextFromPdf(file);
    const chunks = this.splitByTokens(text, 3000, 300);

    this.logger.log(`Split CV into ${chunks.length} chunks`);

    const chunkResults: ExtractedData[] = [];
    for (const chunk of chunks) {
      const result = await this.extractData(chunk);
      chunkResults.push(result);
    }

    let mergedData = this.mergeResults(chunkResults);
    if (mergedData.experiences) {
      mergedData = {
        ...mergedData,
        experiences: this.deduplicateExperiences(mergedData.experiences),
      };
    }

    await this.updateProfileIfEmpty(userId, mergedData);
    await this.generateAndSaveChunkEmbeddings(userId, chunks);

    return { message: 'CV processed successfully', data: mergedData };
  }

  private async extractTextFromPdf(file: Express.Multer.File): Promise<string> {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment
    const data: PdfParseResult = await pdf(file.buffer);
    return data.text;
  }

  private splitByTokens(
    text: string,
    maxTokens: number,
    overlap: number,
  ): string[] {
    const enc = encodingForModel('gpt-3.5-turbo');
    const tokens = enc.encode(text);
    const chunks: string[] = [];

    for (let i = 0; i < tokens.length; i += maxTokens - overlap) {
      const chunkTokens = tokens.slice(i, i + maxTokens);
      chunks.push(enc.decode(chunkTokens));
      if (i + maxTokens >= tokens.length) break;
    }
    return chunks;
  }

  private async extractData(text: string): Promise<ExtractedData> {
    const parser = StructuredOutputParser.fromZodSchema(
      z.object({
        name: z.string().optional().describe("User's full name"),
        description: z
          .string()
          .optional()
          .describe('Short professional summary'),
        title: z.string().optional().describe('Current or desired job title'),
        experiences: z
          .array(
            z.object({
              position: z.string(),
              company: z.string(),
              startDate: z.string().optional().nullable(),
              endDate: z.string().optional().nullable(),
              description: z.string().optional().nullable(),
            }),
          )
          .optional(),
      }),
    );

    const prompt = `You are an expert CV parser. Extract the following information from the CV text below.
    
    CRITICAL INSTRUCTIONS:
    1. Return ONLY JSON. No markdown formatting.
    2. If a field is not found, return null or omit it. DO NOT invent information.
    3. For current roles, 'endDate' should be null or 'Present'.
    4. Be precise with dates.

    CV TEXT:
    ${text}
    
    ${parser.getFormatInstructions()}`;

    try {
      const response = await (this.llm as unknown as Runnable).invoke(prompt);
      return await parser.parse(response.content as string);
    } catch (e) {
      this.logger.error('Failed to parse LLM output', e);
      return {};
    }
  }

  private mergeResults(results: ExtractedData[]): ExtractedData {
    const merged: ExtractedData = {};

    for (const res of results) {
      if (!merged.name && res.name) merged.name = res.name;
      if (!merged.description && res.description)
        merged.description = res.description;
      if (!merged.title && res.title) merged.title = res.title;

      if (res.experiences && res.experiences.length > 0) {
        merged.experiences = [
          ...(merged.experiences || []),
          ...res.experiences,
        ];
      }
    }
    return merged;
  }

  private deduplicateExperiences(exps: Experience[]): Experience[] {
    const unique = new Map<string, Experience>();

    for (const exp of exps) {
      const key = `${exp.position}|${exp.company}|${exp.startDate || ''}`;
      if (!unique.has(key)) {
        unique.set(key, exp);
      }
    }
    return Array.from(unique.values());
  }

  private async updateProfileIfEmpty(userId: string, data: ExtractedData) {
    let profile = await this.profilesRepository.findOne({ where: { userId } });

    if (!profile) {
      const newProfile = this.profilesRepository.create({
        userId,
        name: data.name,
        description: data.description,
        positionTitle: data.title,
      });
      profile = await this.profilesRepository.save(newProfile);

      if (data.experiences && data.experiences.length > 0) {
        const profileId = profile.id;
        const experiences = data.experiences.map((exp) =>
          this.experienceRepository.create({
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
            profile: { id: profileId } as any,
            position: exp.position,
            company: exp.company,
            startDate: exp.startDate,
            endDate: exp.endDate,
            description: exp.description,
          }),
        );
        await this.experienceRepository.save(experiences);
      }
    } else {
      const updates: Partial<UserProfile> = {};
      if (!profile.name && data.name) updates.name = data.name;
      if (!profile.description && data.description)
        updates.description = data.description;
      if (!profile.positionTitle && data.title)
        updates.positionTitle = data.title;

      if (Object.keys(updates).length > 0) {
        await this.profilesRepository.update({ userId }, updates);
      }

      const profileId = profile.id;
      const count = await this.experienceRepository.count({
        where: { profileId },
      });
      if (count === 0 && data.experiences && data.experiences.length > 0) {
        const experiences = data.experiences.map((exp) =>
          this.experienceRepository.create({
            // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
            profile: { id: profileId } as any,
            position: exp.position,
            company: exp.company,
            startDate: exp.startDate,
            endDate: exp.endDate,
            description: exp.description,
          }),
        );
        await this.experienceRepository.save(experiences);
      }
    }
  }

  private async generateAndSaveChunkEmbeddings(
    userId: string,
    chunks: string[],
  ) {
    await this.cvChunkRepository.delete({ userId });

    for (let i = 0; i < chunks.length; i++) {
      const text = chunks[i];
      const embedding = await this.embeddings.embedQuery(text);
      const vectorString = `[${embedding.join(',')}]`;

      const chunk = this.cvChunkRepository.create({
        userId,
        chunkIndex: i,
        text,
      });
      await this.cvChunkRepository.save(chunk);

      await this.cvChunkRepository.query(
        `UPDATE "user_cv_chunk" SET "vector" = $1::vector WHERE "id" = $2`,
        [vectorString, chunk.id],
      );
    }
  }
}
