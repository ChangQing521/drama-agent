/**
 * Memory Summarizer
 *
 * Automatically summarizes accumulated messages when the count
 * exceeds a configurable threshold (default 20).
 * Summaries are stored as 'summary' type memories and linked
 * to their source message IDs via related_message_ids.
 */

import { v4 as uuidv4 } from 'uuid';
import db from '../db/knex';
import { executeWithFallback } from '../ai/fallback-chain';
import { generateText } from '../ai/providers/openai-compatible';
import { embed } from './EmbeddingEngine';
import { getVectorStore } from './VectorStore';
import { emitEvent } from '../utils/socket-emit';


const DEFAULT_SUMMARIZE_THRESHOLD = 20;

const SUMMARIZE_SYSTEM_PROMPT = `You are a memory summarizer for a drama/story generation AI assistant.
Summarize the following conversation messages into a concise narrative that preserves:
- Key plot points and story developments
- Character actions, decisions, and relationships
- Important creative decisions and their rationale
- Scene descriptions and setting details

Keep the summary under 500 words. Write in a clear, chronological narrative style.`;

/**
 * Check if unsummarized messages exceed the threshold for an isolation key,
 * and if so, generate and store a summary memory.
 */
export async function checkAndSummarize(
  projectId: string,
  isolationKey: string,
): Promise<void> {
  const threshold = await getSummaryThreshold();

  // Count unsummarized messages
  const row = await db('memories')
    .where({ isolation_key: isolationKey, type: 'message', summarized: 0 })
    .count('id as cnt')
    .first();

  const count = (row?.cnt as number) ?? 0;
  if (count < threshold) return;

  // Fetch the unsummarized messages in chronological order
  const messages = await db('memories')
    .where({ isolation_key: isolationKey, type: 'message', summarized: 0 })
    .orderBy('create_time', 'asc');

  if (messages.length === 0) return;

  emitEvent('memory:summarizing', { isolationKey, messageCount: messages.length });

  try {
    const conversationText = messages
      .map((m) => `[${m.role ?? 'unknown'}] ${m.content}`)
      .join('\n');

    const prompt = `Please summarize the following conversation:\n\n${conversationText}`;

    // Use fallback chain for AI call
    const result = await executeWithFallback('text', async (provider) => {
      const res = await generateText(prompt, provider, {
        system: SUMMARIZE_SYSTEM_PROMPT,
        temperature: 0.3,
        maxTokens: 1024,
      });
      return res.text;
    });

    // Embed the summary for vector retrieval
    const embedding = await embed(result);

    // Store the summary memory
    const summaryId = uuidv4();
    await db('memories').insert({
      id: summaryId,
      isolation_key: isolationKey,
      type: 'summary',
      role: null,
      name: null,
      content: result,
      embedding: JSON.stringify(embedding),
      related_message_ids: JSON.stringify(messages.map((m) => m.id)),
      summarized: 0,
      canvas_binding: null,
      create_time: Date.now(),
    });

    // Insert the summary into the vector index before hiding source messages.
    // A failed index write is visible to operations and leaves the source
    // messages retrievable until the index can be rebuilt.
    try {
      await indexSummaryInVectorStore(projectId, summaryId, embedding);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[Summarizer] Failed to index summary ${summaryId}:`, errorMsg);
      emitEvent('memory:summary-index-error', { isolationKey, summaryId, error: errorMsg });
      return;
    }

    // Mark original messages as summarized only after the summary is retrievable.
    await db('memories')
      .whereIn(
        'id',
        messages.map((m) => m.id),
      )
      .update({ summarized: 1 });

    emitEvent('memory:summarized', {
      isolationKey,
      summaryId,
      messageCount: messages.length,
    });

    console.log(
      `[Summarizer] Summarized ${messages.length} messages for ${isolationKey}`,
    );
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[Summarizer] Failed to summarize for ${isolationKey}:`, errorMsg);
    emitEvent('memory:summarize-error', { isolationKey, error: errorMsg });
  }
}

/** Store a persisted summary in the same project HNSW index as source messages. */
export async function indexSummaryInVectorStore(
  projectId: string,
  summaryId: string,
  embedding: number[],
): Promise<void> {
  getVectorStore(projectId).insert(summaryId, embedding);
}

/**
 * Read the summary threshold from the settings table.
 * Falls back to DEFAULT_SUMMARIZE_THRESHOLD if not configured.
 */
async function getSummaryThreshold(): Promise<number> {
  try {
    const row = await db('settings')
      .where({ key: 'summary_threshold_messages' })
      .first();
    if (row) {
      const val = parseInt(row.value as string, 10);
      if (!isNaN(val) && val > 0) return val;
    }
  } catch {
    // settings table might not exist yet
  }
  return DEFAULT_SUMMARIZE_THRESHOLD;
}
