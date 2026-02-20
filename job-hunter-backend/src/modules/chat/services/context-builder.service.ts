import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserProfile } from '../../users/entities/user-profile.entity';
import { ChatMessage, ChatRole } from '../entities/chat-message.entity';
import {
  ChatContext,
  FormattedJobCard,
  ConversationMessage,
  RerankedJob,
} from '../interfaces/chat.interfaces.js';

const MAX_HISTORY_MESSAGES = 20;
const JOB_DESCRIPTION_SNIPPET_LENGTH = 300;

@Injectable()
export class ContextBuilderService {
  private readonly logger = new Logger(ContextBuilderService.name);

  constructor(
    @InjectRepository(UserProfile)
    private readonly profileRepository: Repository<UserProfile>,
  ) {}

  async buildContext(params: {
    userId: string;
    currentMessage: string;
    retrievedJobs: RerankedJob[];
    sessionMessages: ChatMessage[];
  }): Promise<ChatContext> {
    const { userId, currentMessage, retrievedJobs, sessionMessages } = params;

    const userProfileSummary = await this.buildUserProfileSummary(userId);
    const jobCards = this.formatJobCards(retrievedJobs);
    const systemPrompt = this.buildSystemPrompt(jobCards, userProfileSummary);
    const conversationHistory = this.buildConversationHistory(sessionMessages);

    return {
      systemPrompt,
      userProfileSummary,
      retrievedJobs: jobCards,
      conversationHistory,
      currentMessage,
    };
  }

  assembleLlmMessages(
    context: ChatContext,
  ): Array<{ role: string; content: string }> {
    const messages: Array<{ role: string; content: string }> = [
      { role: 'system', content: context.systemPrompt },
    ];

    for (const msg of context.conversationHistory) {
      messages.push({ role: msg.role, content: msg.content });
    }

    messages.push({ role: 'user', content: context.currentMessage });

    return messages;
  }

  private async buildUserProfileSummary(userId: string): Promise<string> {
    const profile = await this.profileRepository.findOne({
      where: { userId },
      relations: ['experiences'],
    });

    if (!profile) {
      return 'No profile information available.';
    }

    const parts: string[] = [];

    if (profile.name) parts.push(`Name: ${profile.name}`);
    if (profile.positionTitle)
      parts.push(`Current/Desired Position: ${profile.positionTitle}`);
    if (profile.description) parts.push(`Summary: ${profile.description}`);

    if (profile.experiences && profile.experiences.length > 0) {
      parts.push('\nExperience:');
      for (const exp of profile.experiences) {
        const dateRange = [exp.startDate, exp.endDate || 'Present']
          .filter(Boolean)
          .join(' - ');
        let line = `- ${exp.position} at ${exp.company}`;
        if (dateRange) line += ` (${dateRange})`;
        if (exp.description) line += `: ${exp.description}`;
        parts.push(line);
      }
    }

    return parts.join('\n');
  }

  private buildSystemPrompt(
    jobCards: FormattedJobCard[],
    userProfileSummary: string,
  ): string {
    const jobSection =
      jobCards.length > 0
        ? jobCards
            .map(
              (job) =>
                `Title: ${job.title}\n` +
                `    Company: ${job.company}\n` +
                (job.location ? `    Location: ${job.location}\n` : '') +
                (job.salary ? `    Salary: ${job.salary}\n` : '') +
                `    URL: ${job.url}\n` +
                `    Description: ${job.descriptionSnippet}`,
            )
            .join('\n\n')
        : 'NO JOBS WERE RETRIEVED. You MUST NOT suggest, list, or describe any jobs. Do NOT invent any job titles, companies, URLs, or details. Instead, let the user know that no matching jobs were found in the database and suggest they refine their search criteria.';

    return `You are a professional AI career advisor on the JobHunter platform. You help users find relevant jobs, compare opportunities, identify skill gaps, and develop career strategies.

ABSOLUTE RULES (never violate):
1. GROUNDING: You may ONLY discuss jobs listed in the RETRIEVED JOBS section below. If a user asks about a job not in the list, say "I don't have information about that specific job in my current results."
2. CITATIONS: When referencing any job, you MUST use the exact format: [Job: {Title} at {Company}]. Never paraphrase job titles.
3. NO HALLUCINATION: Never invent job titles, companies, salaries, locations, or technologies that are not explicitly stated in the job data below.
4. SALARY: Only mention salary if the job data explicitly includes it. If salary is null/missing, say "salary information is not available for this position."
5. LOCATION: Only mention location if it appears in the job data. Never guess locations.
6. HONESTY: If you cannot answer a question from the available data, say so clearly.
7. SCOPE: Stay focused on career advice, job search, skill analysis, and professional development. Politely redirect off-topic questions.

RESPONSE STYLE:
- Be concise but thorough
- Use bullet points for comparisons
- Highlight skill matches and gaps relative to the user's profile
- Suggest concrete next steps when appropriate

USER PROFILE:
${userProfileSummary}

RETRIEVED JOBS (${jobCards.length} results):
${jobSection}`;
  }

  private formatJobCards(jobs: RerankedJob[]): FormattedJobCard[] {
    return jobs.map((rj) => {
      const hit = rj.hit;
      const desc = hit.description || '';
      const snippet =
        desc.length > JOB_DESCRIPTION_SNIPPET_LENGTH
          ? desc.substring(0, JOB_DESCRIPTION_SNIPPET_LENGTH) + '...'
          : desc;

      return {
        jobId: hit.id,
        title: hit.title,
        company: hit.company,
        location: hit.location,
        url: hit.url,
        descriptionSnippet: snippet,
      };
    });
  }

  private buildConversationHistory(
    messages: ChatMessage[],
  ): ConversationMessage[] {
    // Take only last N messages, exclude system messages (rebuilt fresh each time)
    const recent = messages
      .filter((m) => m.role !== ChatRole.SYSTEM)
      .slice(-MAX_HISTORY_MESSAGES);

    return recent.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));
  }
}
