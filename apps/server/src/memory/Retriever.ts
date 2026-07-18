/**
 * Memory Retriever
 *
 * Provides two retrieval modes:
 * 1. retrieveMemories: Vector similarity search against all memory types
 * 2. deepRetrieveMemories: Search summaries first, then expand to original messages
 */

import db from '../db/knex';
import { embed } from './EmbeddingEngine';
import { getVectorStore } from './VectorStore';
import type { MemoryEntry, RetrieveOptions } from '@drama-engine/shared';

/**
 * Convert a database row to a MemoryEntry (shared type).
 */
function rowToMemoryEntry(row: Record<string, unknown>): MemoryEntry {
  return {
    id: row.id as string,
    isolationKey: row.isolation_key as string,
    type: row.type as MemoryEntry['type'],
    role: row.role as string | null,
    name: row.name as string | null,
    content: row.content as string,
    embedding: null, // strip embedding from retrieval results
    relatedMessageIds: parseJsonField<string[]>(row.related_message_ids, []),
    summarized: row.summarized === 1,
    canvasBinding: parseJsonField<MemoryEntry['canvasBinding']>(
      row.canvas_binding,
      null,
    ),
    createTime: row.create_time as number,
  };
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

/**
 * Retrieve memories by vector similarity search.
 *
 * 1. Embed the query text
 * 2. Search the HNSW index for top-K nearest neighbors
 * 3. Fetch full records from the database, filtered by isolationKey
 * 4. Return ranked results
 */
export async function retrieveMemories(
  options: RetrieveOptions,
): Promise<MemoryEntry[]> {
  return retrieveMemoriesByType(options);
}

async function retrieveMemoriesByType(
  options: RetrieveOptions,
  memoryType?: MemoryEntry['type'],
): Promise<MemoryEntry[]> {
  const { query, isolationKey, topK = 10 } = options;
  const projectId = isolationKey.split(':')[0];

  // Embed the query
  const queryVector = await embed(query);

  // Search the vector store (fetch extra candidates for filtering)
  const store = getVectorStore(projectId);
  const candidates = store.search(queryVector, topK * 10);

  if (candidates.length === 0) return [];

  // Fetch matching records from DB, filtered by isolationKey
  const ids = candidates.map((c) => c.id);
  let queryBuilder = db('memories')
    .whereIn('id', ids)
    .where({ isolation_key: isolationKey });
  if (memoryType) queryBuilder = queryBuilder.where({ type: memoryType });
  const rows = await queryBuilder;

  // Build a score map and sort by relevance
  const scoreMap = new Map(candidates.map((c) => [c.id, c.score]));

  const entries = rows
    .map(rowToMemoryEntry)
    .sort((a, b) => (scoreMap.get(b.id) ?? 0) - (scoreMap.get(a.id) ?? 0))
    .slice(0, topK);

  return entries;
}

/**
 * Deep retrieval: search summaries first, then expand to original messages.
 *
 * 1. Vector search for relevant summaries
 * 2. Extract related_message_ids from matched summaries
 * 3. Fetch and return the original messages in chronological order
 *
 * If no summaries are found, falls back to standard retrieval.
 */
export async function deepRetrieveMemories(
  options: RetrieveOptions,
): Promise<MemoryEntry[]> {
  const { isolationKey, topK = 10 } = options;

  // Search for relevant summaries
  const summaries = await retrieveMemoriesByType({
    ...options,
    topK: 5, // fewer summaries, each expands to many messages
  }, 'summary');

  if (summaries.length === 0) {
    // No summaries found; fall back to standard retrieval
    return retrieveMemories(options);
  }

  // Collect related message IDs from matched summaries
  const messageIds: string[] = [];
  for (const summary of summaries) {
    messageIds.push(...summary.relatedMessageIds);
  }

  // Deduplicate
  const uniqueIds = [...new Set(messageIds)];
  if (uniqueIds.length === 0) return summaries;

  // Fetch the original messages
  const rows = await db('memories')
    .whereIn('id', uniqueIds)
    .where({ isolation_key: isolationKey })
    .orderBy('create_time', 'asc')
    .limit(topK);

  return rows.map(rowToMemoryEntry);
}
