import { ScoringWeights } from '../interfaces/search.interfaces.js';

export const DEFAULT_SCORING_WEIGHTS: Readonly<ScoringWeights> = {
  keyword: 0.6,
  vector: 0.3,
  freshness: 0.1,
  bm25k: 10,
  freshnessHalfLife: 7,
};

/** Number of candidates to retrieve from each source (BM25, KNN) */
export const CANDIDATE_POOL_SIZE = 100;

/** Minimum combined score to include in final results */
export const MIN_COMBINED_SCORE = 0.2;
