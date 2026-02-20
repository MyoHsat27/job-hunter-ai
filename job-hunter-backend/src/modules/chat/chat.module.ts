import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatSession } from './entities/chat-session.entity.js';
import { ChatMessage } from './entities/chat-message.entity.js';
import { ChatController } from './controllers/chat.controller.js';
import { ChatService } from './services/chat.service.js';
import { ContextBuilderService } from './services/context-builder.service.js';
import { RerankerService } from './services/reranker.service.js';
import { CrossEncoderRerankerService } from './services/cross-encoder-reranker.service.js';
import { IntentDetectorService } from './services/intent-detector.service.js';
import { SearchModule } from '../search/search.module.js';
import { EmbeddingsModule } from '../embeddings/embeddings.module.js';
import { UserProfile } from '../users/entities/user-profile.entity.js';
import { UserCvChunk } from '../users/entities/user-cv-chunk.entity.js';
import { Job } from '../jobs/entities/job.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChatSession,
      ChatMessage,
      UserProfile,
      UserCvChunk,
      Job,
    ]),
    SearchModule,
    EmbeddingsModule,
  ],
  controllers: [ChatController],
  providers: [
    ChatService,
    ContextBuilderService,
    RerankerService,
    CrossEncoderRerankerService,
    IntentDetectorService,
  ],
})
export class ChatModule {}
