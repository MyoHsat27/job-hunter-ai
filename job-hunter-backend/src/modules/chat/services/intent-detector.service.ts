import { Injectable, Logger } from '@nestjs/common';
import {
  UserIntent,
  IntentClassification,
  ConversationMessage,
} from '../interfaces/chat.interfaces.js';

const JOB_SEARCH_KEYWORDS = [
  'find',
  'search',
  'looking for',
  'jobs',
  'positions',
  'openings',
  'hiring',
  'remote',
  'on-site',
  'onsite',
  'hybrid',
  'full-time',
  'part-time',
  'contract',
  'internship',
  'vacancy',
  'role',
  'opportunity',
];

const JOB_COMPARISON_KEYWORDS = [
  'compare',
  'which is better',
  'difference between',
  'vs',
  'versus',
  'pros and cons',
  'which one',
  'which should',
  'better option',
  'rank these',
];

const CAREER_ADVICE_KEYWORDS = [
  'career',
  'path',
  'transition',
  'skill gap',
  'should i',
  'what skills',
  'how to get into',
  'career change',
  'growth',
  'advancement',
  'salary expectation',
  'negotiate',
  'market',
  'industry',
];

const RESUME_HELP_KEYWORDS = [
  'resume',
  'cv',
  'tailor',
  'cover letter',
  'apply',
  'application',
  'customize',
  'highlight',
  'emphasize',
  'portfolio',
  'linkedin',
];

const FOLLOW_UP_PATTERNS = [
  'tell me more',
  'more details',
  'what about',
  'why',
  'how',
  'elaborate',
  'explain',
  'that one',
  'this one',
  'the first',
  'the second',
  'the third',
  'the last',
  'go on',
  'continue',
  'and',
  'also',
  'yes',
  'ok',
  'sure',
];

const CONVERSATIONAL_PATTERNS = [
  'hello',
  'hi',
  'hey',
  'thanks',
  'thank you',
  'bye',
  'goodbye',
  'good morning',
  'good evening',
  'how are you',
  "what's up",
  'help',
  'who are you',
  'what can you do',
];

// Words to strip when extracting the search query
const INTENT_STRIP_WORDS = [
  'find',
  'search',
  'looking',
  'for',
  'me',
  'show',
  'get',
  'list',
  'any',
  'some',
  'please',
  'can',
  'you',
  'i',
  'am',
  'want',
  'need',
  'a',
  'an',
  'the',
  'jobs',
  'positions',
  'openings',
  'roles',
  'opportunities',
  'in',
  'at',
  'with',
];

@Injectable()
export class IntentDetectorService {
  private readonly logger = new Logger(IntentDetectorService.name);

  classify(
    message: string,
    recentMessages: ConversationMessage[],
  ): IntentClassification {
    const lower = message.toLowerCase().trim();

    // Check specific intents FIRST (order matters: more specific first)
    // This prevents generic words like "help" from short-circuiting job queries
    if (this.matchesAny(lower, JOB_COMPARISON_KEYWORDS)) {
      return {
        intent: UserIntent.JOB_COMPARISON,
        searchQuery: this.extractSearchQuery(lower),
        requiresRetrieval: true,
      };
    }

    if (this.matchesAny(lower, RESUME_HELP_KEYWORDS)) {
      return {
        intent: UserIntent.RESUME_HELP,
        searchQuery: this.extractSearchQuery(lower),
        requiresRetrieval: true,
      };
    }

    if (this.matchesAny(lower, CAREER_ADVICE_KEYWORDS)) {
      return {
        intent: UserIntent.CAREER_ADVICE,
        searchQuery: this.extractSearchQuery(lower),
        requiresRetrieval: true,
      };
    }

    if (this.matchesAny(lower, JOB_SEARCH_KEYWORDS)) {
      return {
        intent: UserIntent.JOB_SEARCH,
        searchQuery: this.extractSearchQuery(lower),
        requiresRetrieval: true,
      };
    }

    // Only check conversational AFTER specific intents didn't match
    if (this.matchesWholeWord(lower, CONVERSATIONAL_PATTERNS)) {
      return {
        intent: UserIntent.CONVERSATIONAL,
        requiresRetrieval: false,
      };
    }

    // Short messages with prior assistant context are likely follow-ups
    const hasRecentAssistantResponse = recentMessages.some(
      (m) => m.role === 'assistant',
    );
    if (lower.length < 30 && hasRecentAssistantResponse) {
      if (this.matchesAny(lower, FOLLOW_UP_PATTERNS)) {
        return {
          intent: UserIntent.FOLLOW_UP,
          requiresRetrieval: false,
        };
      }
    }

    // Default: if there's enough substance, treat as job search
    if (lower.split(/\s+/).length >= 3) {
      return {
        intent: UserIntent.JOB_SEARCH,
        searchQuery: lower,
        requiresRetrieval: true,
      };
    }

    // Very short, ambiguous message with context → follow-up
    if (hasRecentAssistantResponse) {
      return {
        intent: UserIntent.FOLLOW_UP,
        requiresRetrieval: false,
      };
    }

    return {
      intent: UserIntent.CONVERSATIONAL,
      requiresRetrieval: false,
    };
  }

  private matchesAny(text: string, patterns: string[]): boolean {
    return patterns.some((pattern) => text.includes(pattern));
  }

  /** Use word-boundary matching for conversational patterns to avoid
   *  false positives like "help" matching "help me find a job" */
  private matchesWholeWord(text: string, patterns: string[]): boolean {
    return patterns.some((pattern) => {
      const regex = new RegExp(
        `\\b${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
      );
      return regex.test(text);
    });
  }

  private extractSearchQuery(text: string): string {
    const words = text.split(/\s+/);
    const filtered = words.filter((word) => !INTENT_STRIP_WORDS.includes(word));
    const query = filtered.join(' ').trim();
    return query || text;
  }
}
