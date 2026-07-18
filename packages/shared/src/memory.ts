export type MemoryType = 'message' | 'summary' | 'entity';
export type EntityType = 'character' | 'scene' | 'prop' | 'plot-thread';

export interface MemoryEntry {
  id: string;
  isolationKey: string;
  type: MemoryType;
  role: string | null;
  name: string | null;
  content: string;
  embedding: number[] | null;
  relatedMessageIds: string[];
  summarized: boolean;
  canvasBinding: {
    sourceNodeId?: string;
    linkedNodeIds?: string[];
    chapter?: number;
    scene?: number;
    characterIds?: string[];
  } | null;
  createTime: number;
}

export interface RetrieveOptions {
  query: string;
  isolationKey: string;
  topK?: number;
  filter?: {
    characterIds?: string[];
    chapter?: { max?: number; min?: number };
  };
}
