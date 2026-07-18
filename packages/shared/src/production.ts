export type ProductionRunStatus =
  | 'draft'
  | 'queued'
  | 'running'
  | 'waiting_approval'
  | 'blocked'
  | 'failed'
  | 'completed'
  | 'cancelled';

export type ProductionTaskStatus =
  | 'pending'
  | 'queued'
  | 'running'
  | 'waiting_approval'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export type ProductionTaskKind = 'agent' | 'script' | 'director' | 'asset' | 'storyboard' | 'image' | 'video' | 'pipeline' | 'manual';
export type ApprovalStatus = 'not_required' | 'pending' | 'approved' | 'rejected';

export interface ProductionRunTaskInput {
  id?: string;
  parentTaskId?: string | null;
  kind: ProductionTaskKind;
  title: string;
  input?: Record<string, unknown>;
  requiresApproval?: boolean;
  generationTaskId?: string | null;
  pipelineRunId?: string | null;
}

export interface ProductionRunInput {
  projectId: string;
  name: string;
  source?: 'manual' | 'agent' | 'pipeline';
  intent?: Record<string, unknown>;
  context?: Record<string, unknown>;
  policy?: Record<string, unknown>;
  tasks?: ProductionRunTaskInput[];
}
