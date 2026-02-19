import { SearchHit } from '../../search/interfaces/search.interfaces.js';

export interface ChatContext {
  systemPrompt: string;
  userProfileSummary: string;
  retrievedJobs: FormattedJobCard[];
  conversationHistory: ConversationMessage[];
  currentMessage: string;
}

export interface FormattedJobCard {
  jobId: string;
  title: string;
  company: string;
  location?: string;
  salary?: string;
  employmentType?: string;
  url: string;
  descriptionSnippet: string;
}

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface RerankedJob {
  hit: SearchHit;
  personalizedScore: number;
}

export enum UserIntent {
  JOB_SEARCH = 'job_search',
  JOB_COMPARISON = 'job_comparison',
  CAREER_ADVICE = 'career_advice',
  RESUME_HELP = 'resume_help',
  CONVERSATIONAL = 'conversational',
  FOLLOW_UP = 'follow_up',
}

export interface IntentClassification {
  intent: UserIntent;
  searchQuery?: string;
  requiresRetrieval: boolean;
}

export interface StreamChunk {
  type: 'token' | 'metadata' | 'done' | 'error';
  content?: string;
  metadata?: {
    citedJobs?: Array<{
      jobId: string;
      title: string;
      company: string;
      url: string;
    }>;
    intent?: string;
  };
}
