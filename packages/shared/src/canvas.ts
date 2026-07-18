export type NodeType = 'episode' | 'storyboard' | 'character' | 'scene' | 'media' | 'memory';
export type EdgeType = 'story-flow' | 'pipeline' | 'memory-link' | 'tail-frame';

export interface CanvasNodeData {
  label: string;
  status?: string;
  memoryCount?: number;
  [key: string]: unknown;
}

export interface CanvasLayout {
  nodes: Array<{
    id: string;
    type: NodeType;
    position: { x: number; y: number };
    data: CanvasNodeData;
  }>;
  edges: Array<{
    id: string;
    type: EdgeType;
    source: string;
    target: string;
    data?: Record<string, unknown>;
  }>;
  viewport: { x: number; y: number; zoom: number };
}
