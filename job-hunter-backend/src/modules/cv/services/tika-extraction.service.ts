import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class TikaExtractionService {
  private readonly logger = new Logger(TikaExtractionService.name);
  private readonly tikaUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.tikaUrl = this.configService.get<string>(
      'TIKA_URL',
      'http://localhost:9998',
    );
  }

  async extractText(fileBuffer: Buffer, mimeType?: string): Promise<string> {
    try {
      const text = await this.callTika(fileBuffer, mimeType);
      if (text && text.trim().length > 0) {
        return this.cleanExtractedText(text);
      }
      this.logger.warn(
        'Tika returned empty text, falling back to basic extraction',
      );
      return '';
    } catch (error) {
      this.logger.error(
        `Tika extraction failed: ${String(error)}. Service may be unavailable.`,
      );
      throw error;
    }
  }

  async extractMetadata(
    fileBuffer: Buffer,
    mimeType?: string,
  ): Promise<Record<string, unknown>[]> {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (mimeType) {
        headers['Content-Type'] = mimeType;
      }

      const response = await fetch(`${this.tikaUrl}/rmeta`, {
        method: 'PUT',
        headers,
        body: new Uint8Array(fileBuffer),
      });

      if (!response.ok) {
        throw new Error(`Tika /rmeta responded with status ${response.status}`);
      }

      return (await response.json()) as Record<string, unknown>[];
    } catch (error) {
      this.logger.error(`Tika metadata extraction failed: ${String(error)}`);
      return [];
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.tikaUrl}/version`, {
        method: 'GET',
        signal: AbortSignal.timeout(3000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  private async callTika(
    fileBuffer: Buffer,
    mimeType?: string,
  ): Promise<string> {
    const headers: Record<string, string> = {
      Accept: 'text/plain',
    };
    if (mimeType) {
      headers['Content-Type'] = mimeType;
    }

    const response = await fetch(`${this.tikaUrl}/tika`, {
      method: 'PUT',
      headers,
      body: new Uint8Array(fileBuffer),
    });

    if (!response.ok) {
      throw new Error(`Tika responded with status ${response.status}`);
    }

    return response.text();
  }

  /**
   * Clean extracted text: normalize whitespace, remove excessive blank lines,
   * and trim control characters that can confuse LLMs.
   */
  private cleanExtractedText(text: string): string {
    return (
      text
        // Remove null bytes and control characters (except newlines/tabs)
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        // Collapse multiple spaces into one
        .replace(/ {2,}/g, ' ')
        // Collapse 3+ consecutive newlines into 2
        .replace(/\n{3,}/g, '\n\n')
        // Trim each line
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .trim()
    );
  }
}
