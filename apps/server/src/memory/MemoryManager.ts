/**
 * Memory Manager
 *
 * Central orchestrator for the memory system.
 * Provides high-level operations: store, retrieve, deep-retrieve,
 * and canvas-node-bound memory queries.
 *
 * Delegates to:
 * - EmbeddingEngine for vectorization
 * - VectorStore for HNSW index operations
 * - Summarizer for automatic message condensation
 * - Retriever for vector and deep retrieval
 */

import { v4 as uuidv4 } from 'uuid';
import db from '../db/knex';
import { embed } from './EmbeddingEngine';
import { getVectorStore, saveAllVectorStores } from './VectorStore';
import { checkAndSummarize } from './Summarizer';
import { retrieveMemories, deepRetrieveMemories } from './Retriever';
import { resolveMemoryIsolationKey, type MemoryIsolationOptions } from './MemoryScope';
import { emitEvent } from '../utils/socket-emit';
import type { MemoryEntry } from '@drama-engine/shared';
import type { AgentMessage, AgentType } from '@drama-engine/shared';

// Re-export retrieval functions for convenience
export { retrieveMemories, deepRetrieveMemories };

// ── Periodic auto-save ─────────────────────────────────────────────────────

const SAVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
let saveTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Start periodic auto-save of all vector store indices.
 * Call this once at server startup.
 */
export function startPeriodicSave(): void {
  if (saveTimer) return; // already running

  saveTimer = setInterval(() => {
    try {
      saveAllVectorStores();
      console.log('[MemoryManager] Periodic vector index save completed');
    } catch (err) {
      console.error('[MemoryManager] Periodic vector index save failed:', err);
    }
  }, SAVE_INTERVAL_MS);

  // Allow the process to exit even if the timer is active
  if (saveTimer.unref) {
    saveTimer.unref();
  }
}

/**
 * Stop periodic auto-save. Call on graceful shutdown.
 */
export function stopPeriodicSave(): void {
  if (saveTimer) {
    clearInterval(saveTimer);
    saveTimer = null;
  }
}

/**
 * Store an agent message as a memory entry.
 *
 * 1. Embed the message content
 * 2. Insert into the memories table
 * 3. Insert into the HNSW vector index
 * 4. Check if summarization threshold is reached
 *
 * @param projectId - The project this message belongs to
 * @param agentType - The agent type (script, director, storyboard, asset)
 * @param message   - The agent message to store
 * @returns The created MemoryEntry
 */
export async function storeMessage(
  projectId: string,
  agentType: AgentType,
  message: AgentMessage,
  options: MemoryIsolationOptions = {},
): Promise<MemoryEntry> {
  const isolationKey = resolveMemoryIsolationKey(projectId, agentType, options);
  const id = uuidv4();
  const now = Date.now();

  // Embed the message content
  const embedding = await embed(message.content);

  const entry: MemoryEntry = {
    id,
    isolationKey,
    type: 'message',
    role: message.role,
    name: null,
    content: message.content,
    embedding,
    relatedMessageIds: [],
    summarized: false,
    canvasBinding: null,
    createTime: now,
  };

  // Persist to database
  await db('memories').insert({
    id: entry.id,
    isolation_key: entry.isolationKey,
    type: entry.type,
    role: entry.role,
    name: entry.name,
    content: entry.content,
    embedding: JSON.stringify(entry.embedding),
    related_message_ids: JSON.stringify(entry.relatedMessageIds),
    summarized: entry.summarized ? 1 : 0,
    canvas_binding: entry.canvasBinding
      ? JSON.stringify(entry.canvasBinding)
      : null,
    create_time: entry.createTime,
  });

  // Insert into vector index
  const store = getVectorStore(projectId);
  store.insert(id, embedding);

  emitEvent('memory:stored', { id, isolationKey, type: entry.type });

  // Check if we've hit the summarization threshold
  // Fire-and-forget: don't block the caller
  checkAndSummarize(projectId, isolationKey).catch((err) => {
    console.error('[MemoryManager] Background summarization failed:', err);
  });

  return entry;
}

/**
 * Retrieve memories bound to a specific canvas node.
 *
 * Queries memories whose canvas_binding.sourceNodeId matches the given nodeId.
 */
export async function getMemoriesForNode(
  nodeId: string,
  isolationKey: string,
): Promise<MemoryEntry[]> {
  const rows = await db('memories')
    .where({ isolation_key: isolationKey })
    .whereRaw("json_extract(canvas_binding, '$.sourceNodeId') = ?", [nodeId])
    .orderBy('create_time', 'desc');

  return rows.map(rowToMemoryEntry);
}

/**
 * Bind a memory entry to a canvas node.
 */
export async function bindMemoryToNode(
  memoryId: string,
  sourceNodeId: string,
  linkedNodeIds: string[] = [],
): Promise<void> {
  const binding = JSON.stringify({
    sourceNodeId,
    linkedNodeIds,
  });

  await db('memories').where({ id: memoryId }).update({
    canvas_binding: binding,
  });

  emitEvent('memory:bound', { memoryId, sourceNodeId });
}

/**
 * Get all memories for an isolation key, ordered by time.
 */
export async function getMemoriesByIsolation(
  isolationKey: string,
  limit = 100,
): Promise<MemoryEntry[]> {
  const rows = await db('memories')
    .where({ isolation_key: isolationKey })
    .orderBy('create_time', 'desc')
    .limit(limit);

  return rows.map(rowToMemoryEntry);
}

/**
 * Convert a database row to a MemoryEntry.
 */
function rowToMemoryEntry(row: Record<string, unknown>): MemoryEntry {
  return {
    id: row.id as string,
    isolationKey: row.isolation_key as string,
    type: row.type as MemoryEntry['type'],
    role: row.role as string | null,
    name: row.name as string | null,
    content: row.content as string,
    embedding: null, // strip embedding from results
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
