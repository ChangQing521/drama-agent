/**
 * HNSW Vector Store
 *
 * Wraps hnswlib-node for approximate nearest-neighbor search.
 * Persists per-project indices to data/projects/{projectId}/vectors.hnsw.
 * Singleton cache ensures one VectorStore instance per projectId.
 */

import { HierarchicalNSW } from 'hnswlib-node';
import path from 'path';
import fs from 'fs';
import { EMBEDDING_DIM } from './EmbeddingEngine';

// Resolve to monorepo root: apps/server/src/memory -> ../../..
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

const MAX_ELEMENTS = 100_000;
const SPACE = 'cosine' as const;
const AUTO_SAVE_INTERVAL = 100;

export class VectorStore {
  private index: HierarchicalNSW;
  /** Map string memory ID -> numeric HNSW label */
  private idMap: Map<string, number> = new Map();
  /** Reverse map numeric label -> string memory ID */
  private reverseMap: Map<number, string> = new Map();
  private nextLabel = 0;
  private persistDir: string;
  private indexPath: string;
  private mapPath: string;
  /** Counter for inserts since last auto-save */
  private insertsSinceLastSave = 0;

  constructor(private projectId: string) {
    this.persistDir = path.join(PROJECT_ROOT, 'data', 'projects', projectId);
    this.indexPath = path.join(this.persistDir, 'vectors.hnsw');
    this.mapPath = path.join(this.persistDir, 'vectors.hnsw.map.json');

    this.index = new HierarchicalNSW(SPACE, EMBEDDING_DIM);
    this.index.initIndex(MAX_ELEMENTS);
  }

  /**
   * Insert a vector with a string ID.
   * If the ID already exists, this is a no-op.
   * Auto-saves to disk every AUTO_SAVE_INTERVAL inserts.
   */
  insert(id: string, vector: number[]): void {
    if (this.idMap.has(id)) return;

    const label = this.nextLabel++;
    this.idMap.set(id, label);
    this.reverseMap.set(label, id);
    this.index.addPoint(vector, label);

    // Auto-save periodically to prevent data loss
    this.insertsSinceLastSave++;
    if (this.insertsSinceLastSave >= AUTO_SAVE_INTERVAL) {
      this.insertsSinceLastSave = 0;
      try {
        this.save();
        console.log(`[VectorStore] Auto-saved index for project ${this.projectId} (${this.size} vectors)`);
      } catch (err) {
        console.error(`[VectorStore] Auto-save failed for project ${this.projectId}:`, err);
      }
    }
  }

  /**
   * Search for the top-K nearest neighbors.
   * Returns results sorted by descending similarity score.
   */
  search(query: number[], topK = 10): Array<{ id: string; score: number }> {
    const count = this.index.getCurrentCount();
    if (count === 0) return [];

    const k = Math.min(topK, count);
    const result = this.index.searchKnn(query, k);

    // hnswlib returns distances; for cosine space, distance = 1 - similarity
    return result.neighbors.map((label, i) => ({
      id: this.reverseMap.get(label)!,
      score: 1 - result.distances[i],
    }));
  }

  /**
   * Mark a vector as deleted by string ID.
   */
  remove(id: string): void {
    const label = this.idMap.get(id);
    if (label !== undefined) {
      this.index.markDelete(label);
      this.idMap.delete(id);
      this.reverseMap.delete(label);
    }
  }

  /**
   * Persist the index and ID mapping to disk.
   * Creates the project directory if it doesn't exist.
   */
  save(): void {
    fs.mkdirSync(this.persistDir, { recursive: true });
    this.index.writeIndexSync(this.indexPath);

    const mapData = {
      idMap: Object.fromEntries(this.idMap),
      nextLabel: this.nextLabel,
    };
    fs.writeFileSync(this.mapPath, JSON.stringify(mapData), 'utf-8');
  }

  /**
   * Load index and ID mapping from disk.
   * Returns true if files existed and were loaded, false otherwise.
   */
  load(): boolean {
    if (!fs.existsSync(this.indexPath)) return false;

    try {
      this.index.readIndexSync(this.indexPath);

      if (fs.existsSync(this.mapPath)) {
        const raw = fs.readFileSync(this.mapPath, 'utf-8');
        const data = JSON.parse(raw) as { idMap: Record<string, number>; nextLabel: number };

        this.idMap = new Map(Object.entries(data.idMap));
        this.reverseMap = new Map(
          [...this.idMap].map(([id, label]) => [label, id]),
        );
        this.nextLabel = data.nextLabel;
      }

      return true;
    } catch (err) {
      console.error(`[VectorStore] Failed to load index for project ${this.projectId}:`, err);
      return false;
    }
  }

  /** Number of vectors currently indexed (excluding deleted). */
  get size(): number {
    return this.index.getCurrentCount();
  }
}

// ── Singleton cache ──────────────────────────────────────────────────────────

const storeCache = new Map<string, VectorStore>();

/**
 * Get or create a VectorStore for a given projectId.
 * Attempts to load existing persisted data on first access.
 */
export function getVectorStore(projectId: string): VectorStore {
  if (!storeCache.has(projectId)) {
    const store = new VectorStore(projectId);
    store.load(); // best-effort load of existing data
    storeCache.set(projectId, store);
  }
  return storeCache.get(projectId)!;
}

/**
 * Persist all cached VectorStores to disk.
 * Call this on graceful shutdown or periodically.
 */
export function saveAllVectorStores(): void {
  for (const store of storeCache.values()) {
    store.save();
  }
}
