export interface SearchQuery {
  q?: string;
  location?: string;
  searchAfter?: string;
  pageSize?: number;
  debug?: boolean;
}

export interface ScoreBreakdown {
  keywordScore: number;
  vectorScore: number;
  freshnessScore: number;
  finalScore: number;
}

export interface SearchHit {
  id: string;
  title: string;
  company: string;
  description: string;
  location?: string;
  source: string;
  url: string;
  postedAt: Date;
  createdAt: Date;
  updatedAt?: Date;
  _score: number | null;
  _scoreBreakdown?: ScoreBreakdown;
}

export interface PaginatedSearchResult {
  hits: SearchHit[];
  total: number;
  nextPageToken: string | null;
}

export interface JobDocument {
  title: string;
  company: string;
  description: string;
  location?: string;
  source: string;
  url: string;
  postedAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
  embedding?: number[];
}

export interface ReindexResult {
  processed: number;
  failed: number;
}

export interface ScoringWeights {
  keyword: number;
  vector: number;
  freshness: number;
  bm25k: number;
  freshnessHalfLife: number;
}

export interface PaginationCursor {
  q?: string;
  location?: string;
  offset: number;
  pageSize: number;
}
