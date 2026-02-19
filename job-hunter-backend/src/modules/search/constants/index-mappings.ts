import { EMBEDDING_DIMENSIONS } from '../../embeddings/index.js';

export const JOBS_INDEX_PREFIX = 'jobs';
export const JOBS_READ_ALIAS = 'jobs-read';
export const JOBS_WRITE_ALIAS = 'jobs-write';

/** Bump this when mappings change. ensureIndex() will create a new versioned index. */
export const JOBS_INDEX_VERSION = 1;

export function versionedIndexName(version: number): string {
  return `${JOBS_INDEX_PREFIX}-v${version}`;
}

export const JOBS_INDEX_SETTINGS = {
  mappings: {
    properties: {
      title: { type: 'text' as const },
      company: { type: 'text' as const },
      description: { type: 'text' as const },
      location: {
        type: 'text' as const,
        fields: {
          keyword: { type: 'keyword' as const },
        },
      },
      source: { type: 'keyword' as const },
      url: { type: 'keyword' as const },
      postedAt: { type: 'date' as const },
      createdAt: { type: 'date' as const },
      updatedAt: { type: 'date' as const },
      embedding: {
        type: 'dense_vector' as const,
        dims: EMBEDDING_DIMENSIONS,
        index: true,
        similarity: 'cosine' as const,
      },
    },
  },
};
