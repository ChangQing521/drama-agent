/**
 * Memory subsystem barrel export.
 *
 * Public API:
 * - embed, embedBatch, cosineSimilarity  (EmbeddingEngine)
 * - VectorStore, getVectorStore, saveAllVectorStores  (VectorStore)
 * - storeMessage, retrieveMemories, deepRetrieveMemories, getMemoriesForNode  (MemoryManager)
 */

export { embed, embedBatch, cosineSimilarity, EMBEDDING_DIM } from './EmbeddingEngine';
export { VectorStore, getVectorStore, saveAllVectorStores } from './VectorStore';
export {
  createMemoryIsolationKey,
  resolveMemoryIsolationKey,
  assertMemoryIsolationKeyProject,
  type MemoryIsolationOptions,
  type MemoryScope,
} from './MemoryScope';
export {
  storeMessage,
  retrieveMemories,
  deepRetrieveMemories,
  getMemoriesForNode,
  bindMemoryToNode,
  getMemoriesByIsolation,
  startPeriodicSave,
  stopPeriodicSave,
} from './MemoryManager';
