/* eslint-disable @typescript-eslint/no-base-to-string */
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { ChatOllama } from '@langchain/ollama';
import {
  HumanMessage,
  SystemMessage,
  AIMessage,
} from '@langchain/core/messages';
import { Subject, Observable } from 'rxjs';
import { ChatSession } from '../entities/chat-session.entity';
import {
  ChatMessage,
  ChatRole,
  ChatMessageMetadata,
  CitedJob,
} from '../entities/chat-message.entity';
import { SearchService } from '../../search/services/search.service.js';
import { RerankerService } from './reranker.service.js';
import { ContextBuilderService } from './context-builder.service.js';
import { IntentDetectorService } from './intent-detector.service.js';
import {
  StreamChunk,
  RerankedJob,
  ConversationMessage,
} from '../interfaces/chat.interfaces.js';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly llm: ChatOllama;

  constructor(
    @InjectRepository(ChatSession)
    private readonly sessionRepository: Repository<ChatSession>,
    @InjectRepository(ChatMessage)
    private readonly messageRepository: Repository<ChatMessage>,
    private readonly searchService: SearchService,
    private readonly rerankerService: RerankerService,
    private readonly contextBuilder: ContextBuilderService,
    private readonly intentDetector: IntentDetectorService,
    private readonly configService: ConfigService,
  ) {
    this.llm = new ChatOllama({
      baseUrl: this.configService.get<string>(
        'OLLAMA_BASE_URL',
        'http://localhost:11434',
      ),
      model: this.configService.get<string>('OLLAMA_MODEL', 'llama3.2'),
      temperature: 0.3,
    });
  }

  // --- Session CRUD ---

  async createSession(userId: string, title?: string): Promise<ChatSession> {
    const session = this.sessionRepository.create({ userId, title });
    return this.sessionRepository.save(session);
  }

  async listSessions(userId: string): Promise<ChatSession[]> {
    return this.sessionRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  async getSessionMessages(
    userId: string,
    sessionId: string,
    limit?: number,
    offset?: number,
  ): Promise<ChatMessage[]> {
    await this.validateSessionOwnership(userId, sessionId);

    return this.messageRepository.find({
      where: { sessionId },
      order: { createdAt: 'ASC' },
      take: limit,
      skip: offset,
    });
  }

  async deleteSession(userId: string, sessionId: string): Promise<void> {
    await this.validateSessionOwnership(userId, sessionId);
    await this.sessionRepository.delete({ id: sessionId, userId });
  }

  // --- Core Chat Flow ---

  async sendMessage(
    userId: string,
    sessionId: string,
    content: string,
  ): Promise<Observable<StreamChunk>> {
    // 1. Validate ownership
    const session = await this.validateSessionOwnership(userId, sessionId);

    // 2. Save user message
    await this.saveMessage(sessionId, ChatRole.USER, content);

    // 3. Auto-title if first message
    const messageCount = await this.messageRepository.count({
      where: { sessionId },
    });
    if (messageCount === 1) {
      await this.autoTitleSession(session, content);
    }

    // 4. Get recent conversation history
    const recentMessages = await this.getRecentMessages(sessionId, 20);
    const conversationHistory: ConversationMessage[] = recentMessages.map(
      (m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }),
    );

    // 5. Detect intent
    const intentResult = this.intentDetector.classify(
      content,
      conversationHistory,
    );
    this.logger.log(
      `Intent: ${intentResult.intent}, requiresRetrieval: ${intentResult.requiresRetrieval}`,
    );

    // 6. Retrieve and rerank jobs (conditionally)
    let retrievedJobs: RerankedJob[] = [];
    if (intentResult.requiresRetrieval && intentResult.searchQuery) {
      try {
        const searchResults = await this.searchService.search({
          query: intentResult.searchQuery,
          pageSize: 20,
        });
        retrievedJobs = await this.rerankerService.rerankForUser(
          userId,
          searchResults.hits,
          8,
        );
        this.logger.log(
          `Retrieved ${searchResults.hits.length} jobs, reranked to ${retrievedJobs.length}`,
        );
      } catch (error) {
        this.logger.error(
          'Job retrieval failed, proceeding without jobs',
          error,
        );
      }
    }

    // 7. Build context
    const context = await this.contextBuilder.buildContext({
      userId,
      currentMessage: content,
      retrievedJobs,
      sessionMessages: recentMessages,
    });

    // 8. Assemble LLM messages
    const llmMessages = this.contextBuilder.assembleLlmMessages(context);

    // 9. Stream LLM response via SSE
    const subject = new Subject<StreamChunk>();

    this.streamLlmResponse(
      llmMessages,
      retrievedJobs,
      sessionId,
      intentResult.intent,
      subject,
    ).catch((err) => {
      this.logger.error('LLM streaming failed', err);
      subject.next({
        type: 'error',
        content: 'Failed to generate response',
      });
      subject.complete();
    });

    return subject.asObservable();
  }

  // --- Private helpers ---

  private async streamLlmResponse(
    llmMessages: Array<{ role: string; content: string }>,
    retrievedJobs: RerankedJob[],
    sessionId: string,
    intent: string,
    subject: Subject<StreamChunk>,
  ): Promise<void> {
    let fullResponse = '';

    try {
      // Convert to LangChain message format
      const messages = llmMessages.map((msg) => {
        switch (msg.role) {
          case 'system':
            return new SystemMessage(msg.content);
          case 'assistant':
            return new AIMessage(msg.content);
          default:
            return new HumanMessage(msg.content);
        }
      });

      const stream = await this.llm.stream(messages);

      for await (const chunk of stream) {
        const token =
          typeof chunk.content === 'string'
            ? chunk.content
            : String(chunk.content);
        fullResponse += token;
        subject.next({ type: 'token', content: token });
      }

      // Extract citations from the full response
      const citedJobs = this.extractCitedJobs(fullResponse, retrievedJobs);

      // Save assistant message with metadata
      await this.saveMessage(sessionId, ChatRole.ASSISTANT, fullResponse, {
        citedJobs,
        intent,
        retrievedJobCount: retrievedJobs.length,
      });

      // Send metadata event
      subject.next({
        type: 'metadata',
        metadata: {
          citedJobs,
          intent,
        },
      });

      subject.next({ type: 'done' });
    } finally {
      subject.complete();
    }
  }

  private async validateSessionOwnership(
    userId: string,
    sessionId: string,
  ): Promise<ChatSession> {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, userId },
    });

    if (!session) {
      throw new NotFoundException(`Chat session ${sessionId} not found`);
    }

    return session;
  }

  private async getRecentMessages(
    sessionId: string,
    limit: number,
  ): Promise<ChatMessage[]> {
    const messages = await this.messageRepository.find({
      where: { sessionId },
      order: { createdAt: 'ASC' },
    });

    // Return last N messages
    return messages.slice(-limit);
  }

  private async saveMessage(
    sessionId: string,
    role: ChatRole,
    content: string,
    metadata?: ChatMessageMetadata,
  ): Promise<ChatMessage> {
    const message = this.messageRepository.create({
      sessionId,
      role,
      content,
      metadata,
    });
    return this.messageRepository.save(message);
  }

  private extractCitedJobs(
    content: string,
    retrievedJobs: RerankedJob[],
  ): CitedJob[] {
    const citationPattern = /\[Job:\s*(.+?)\s+at\s+(.+?)\]/gi;
    const cited: CitedJob[] = [];
    const seen = new Set<string>();
    let match: RegExpExecArray | null;

    while ((match = citationPattern.exec(content)) !== null) {
      const mentionedTitle = match[1].toLowerCase().trim();
      const mentionedCompany = match[2].toLowerCase().trim();

      for (const rj of retrievedJobs) {
        const hit = rj.hit;
        const hitTitle = hit.title.toLowerCase();
        const hitCompany = hit.company.toLowerCase();

        if (
          (hitTitle.includes(mentionedTitle) ||
            mentionedTitle.includes(hitTitle)) &&
          (hitCompany.includes(mentionedCompany) ||
            mentionedCompany.includes(hitCompany))
        ) {
          if (!seen.has(hit.id)) {
            seen.add(hit.id);
            cited.push({
              jobId: hit.id,
              title: hit.title,
              company: hit.company,
              url: hit.url,
            });
          }
        }
      }
    }

    return cited;
  }

  private async autoTitleSession(
    session: ChatSession,
    firstMessage: string,
  ): Promise<void> {
    if (session.title) return;

    let title = firstMessage.substring(0, 60);
    // Trim to nearest word boundary
    const lastSpace = title.lastIndexOf(' ');
    if (lastSpace > 30) {
      title = title.substring(0, lastSpace);
    }
    if (firstMessage.length > 60) {
      title += '...';
    }

    await this.sessionRepository.update(session.id, { title });
  }
}
