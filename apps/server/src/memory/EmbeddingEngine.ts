/**
 * ONNX Embedding Engine
 *
 * Uses all-MiniLM-L6-v2 (384 dimensions, fp16) via @huggingface/transformers.
 * Model files are loaded from data/models/ (offline-first, no remote fetch).
 */

import { pipeline, env } from '@huggingface/transformers';
import path from 'path';

// Resolve to monorepo root: apps/server/src/memory -> ../../..
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

// Configure transformers.js - allow remote download for first-time setup
env.allowRemoteModels = true;
env.localModelPath = path.join(PROJECT_ROOT, 'data', 'models');

const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
const EMBEDDING_DIM = 384;

// Singleton pipeline instance (lazy-loaded on first use)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let extractorPromise: Promise<any> | null = null;

function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', MODEL_ID, {
      dtype: 'fp16',
      local_files_only: false, // allow first-time download
    });
  }
  return extractorPromise;
}

/**
 * Embed a single text string into a 384-dimensional vector.
 */
export async function embed(text: string): Promise<number[]> {
  const ext = await getExtractor();
  const output = await ext(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data) as number[];
}

/**
 * Embed multiple text strings in batch.
 * Returns an array of 384-dimensional vectors in the same order as input.
 */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  const ext = await getExtractor();
  const results: number[][] = [];

  for (const text of texts) {
    const output = await ext(text, { pooling: 'mean', normalize: true });
    results.push(Array.from(output.data) as number[]);
  }

  return results;
}

/**
 * Compute cosine similarity between two vectors.
 * Returns a value in [-1, 1]. Higher means more similar.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;

  return dot / denominator;
}

/** Embedding dimension constant */
export { EMBEDDING_DIM };
