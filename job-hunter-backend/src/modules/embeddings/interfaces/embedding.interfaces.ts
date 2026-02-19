export const EMBEDDING_DIMENSIONS = 768;

export interface EmbeddingVector {
  vector: number[];
  dimensions: number;
}

export interface JobEmbeddingData {
  title: string;
  company: string;
  description: string;
}
