/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags, ApiQuery } from '@nestjs/swagger';
import { SearchService } from '../services/search.service.js';
import {
  PaginatedSearchResult,
  PaginationCursor,
} from '../interfaces/search.interfaces.js';

@ApiTags('Search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Hybrid search for jobs (keyword + semantic + freshness)',
  })
  @ApiQuery({ name: 'q', required: false, description: 'Keyword query' })
  @ApiQuery({
    name: 'location',
    required: false,
    description: 'Location filter (fuzzy match)',
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    description: 'Results per page (max 50, default 20)',
    type: Number,
  })
  @ApiQuery({
    name: 'searchAfter',
    required: false,
    description: 'Pagination token from previous response nextPageToken',
  })
  @ApiQuery({
    name: 'debug',
    required: false,
    description: 'Include score breakdown per hit',
    type: Boolean,
  })
  @ApiResponse({
    status: 200,
    description: 'Returns paginated list of jobs matching criteria',
  })
  async search(
    @Query('q') query?: string,
    @Query('location') location?: string,
    @Query('pageSize') pageSize?: string,
    @Query('searchAfter') searchAfterToken?: string,
    @Query('debug') debug?: string,
  ): Promise<PaginatedSearchResult> {
    let offset = 0;
    if (searchAfterToken) {
      try {
        const decoded = Buffer.from(searchAfterToken, 'base64').toString(
          'utf-8',
        );
        const cursor: PaginationCursor = JSON.parse(decoded);
        offset = cursor.offset ?? 0;
      } catch {
        // Invalid token — start from beginning
      }
    }

    return this.searchService.search({
      query,
      location,
      offset,
      pageSize: pageSize ? parseInt(pageSize, 10) : undefined,
      debug: debug === 'true',
    });
  }

  @Post('reindex')
  @ApiOperation({
    summary: 'Trigger a full re-index of missed jobs to Elasticsearch',
  })
  @ApiResponse({ status: 201, description: 'Re-index job dispatched' })
  async triggerReindex(): Promise<{ message: string }> {
    await this.searchService.triggerReindex();
    return { message: 'Re-index job dispatched' };
  }

  @Post('force-reindex')
  @ApiOperation({
    summary: 'Force re-index all jobs to Elasticsearch',
  })
  @ApiResponse({
    status: 201,
    description: 'Force re-index job dispatched',
  })
  async triggerForceReindex(): Promise<{ message: string }> {
    await this.searchService.triggerForceReindex();
    return { message: 'Force re-index job dispatched' };
  }
}
