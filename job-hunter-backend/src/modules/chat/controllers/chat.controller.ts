import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import * as express from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../../../common/interfaces/authenticated-request.interface';
import { ChatService } from '../services/chat.service.js';
import { CreateSessionDto } from '../dto/create-session.dto.js';
import { SendMessageDto } from '../dto/send-message.dto.js';
import { StreamChunk } from '../interfaces/chat.interfaces.js';

@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('sessions')
  @ApiOperation({ summary: 'Create a new chat session' })
  @ApiResponse({ status: 201, description: 'Session created' })
  async createSession(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateSessionDto,
  ) {
    return this.chatService.createSession(req.user.userId, dto.title);
  }

  @Get('sessions')
  @ApiOperation({ summary: "List user's chat sessions" })
  @ApiResponse({ status: 200, description: 'Returns list of sessions' })
  async listSessions(@Request() req: AuthenticatedRequest) {
    return this.chatService.listSessions(req.user.userId);
  }

  @Post('sessions/:sessionId/messages')
  @ApiOperation({ summary: 'Send message and stream AI response via SSE' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Streamed AI response via SSE' })
  async sendMessage(
    @Request() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: SendMessageDto,
    @Res() res: express.Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const stream$ = await this.chatService.sendMessage(
      req.user.userId,
      sessionId,
      dto.content,
    );

    stream$.subscribe({
      next: (chunk: StreamChunk) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      },
      complete: () => {
        res.end();
      },
      error: (err: unknown) => {
        res.write(
          `data: ${JSON.stringify({ type: 'error', content: String(err) })}\n\n`,
        );
        res.end();
      },
    });
  }

  @Get('sessions/:sessionId/messages')
  @ApiOperation({ summary: 'Get session message history' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Returns message history' })
  async getMessages(
    @Request() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.chatService.getSessionMessages(
      req.user.userId,
      sessionId,
      limit ? parseInt(limit, 10) : undefined,
      offset ? parseInt(offset, 10) : undefined,
    );
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a chat session' })
  @ApiParam({ name: 'sessionId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Session deleted' })
  async deleteSession(
    @Request() req: AuthenticatedRequest,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    return this.chatService.deleteSession(req.user.userId, sessionId);
  }
}
