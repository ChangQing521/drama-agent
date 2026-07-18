import { ref } from 'vue';
import axios from 'axios';
import type { MemoryEntry } from '@drama-engine/shared';

const client = axios.create({
  baseURL: '/api/memory',
  timeout: 30000,
});

/**
 * Composable for interacting with the memory system from the canvas.
 *
 * Provides:
 * - fetchMemoriesForNode(nodeId, isolationKey): get memories bound to a canvas node
 * - searchMemories(isolationKey, query, topK): vector similarity search
 */
export function useMemoryBinding() {
  const loading = ref(false);
  const error = ref<string | null>(null);

  /**
   * Fetch memories bound to a specific canvas node.
   *
   * @param nodeId - The canvas node ID
   * @param isolationKey - The isolation key (e.g. "projectId:agentType")
   * @returns Array of MemoryEntry objects
   */
  async function fetchMemoriesForNode(
    nodeId: string,
    isolationKey: string,
  ): Promise<MemoryEntry[]> {
    loading.value = true;
    error.value = null;

    try {
      const { data } = await client.get<MemoryEntry[]>(`/node/${nodeId}`, {
        params: { isolationKey },
      });
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      error.value = `Failed to fetch node memories: ${msg}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  /**
   * Search memories by vector similarity.
   *
   * @param isolationKey - The isolation key
   * @param query - The search query text
   * @param topK - Maximum number of results (default 10)
   * @returns Array of MemoryEntry objects
   */
  async function searchMemories(
    isolationKey: string,
    query: string,
    topK = 10,
  ): Promise<MemoryEntry[]> {
    loading.value = true;
    error.value = null;

    try {
      const { data } = await client.post<MemoryEntry[]>('/retrieve', {
        isolationKey,
        query,
        topK,
      });
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      error.value = `Failed to search memories: ${msg}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  return {
    loading,
    error,
    fetchMemoriesForNode,
    searchMemories,
  };
}
