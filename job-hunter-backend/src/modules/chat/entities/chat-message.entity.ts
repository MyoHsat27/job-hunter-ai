import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ChatSession } from './chat-session.entity';

export enum ChatRole {
  USER = 'user',
  ASSISTANT = 'assistant',
  SYSTEM = 'system',
}

export interface CitedJob {
  jobId: string;
  title: string;
  company: string;
  url: string;
}

export interface ChatMessageMetadata {
  citedJobs?: CitedJob[];
  intent?: string;
  retrievedJobCount?: number;
}

@Entity()
export class ChatMessage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column()
  sessionId!: string;

  @Column({
    type: 'enum',
    enum: ChatRole,
  })
  role!: ChatRole;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: ChatMessageMetadata;

  @CreateDateColumn()
  createdAt!: Date;

  @ManyToOne(() => ChatSession, (session) => session.messages, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'sessionId' })
  session!: ChatSession;
}
