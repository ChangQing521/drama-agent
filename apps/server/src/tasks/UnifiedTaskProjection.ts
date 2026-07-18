import db from '../db/knex';

export type UnifiedTaskStatus = 'queued' | 'running' | 'waiting_approval' | 'succeeded' | 'failed' | 'cancelled';

export interface UnifiedTask {
  id: string;
  source: 'production' | 'generation' | 'pipeline';
  sourceId: string;
  projectId: string;
  runId: string | null;
  title: string;
  kind: string;
  status: UnifiedTaskStatus;
  statusReason: string | null;
  createdAt: number;
  updatedAt: number;
  actions: Array<'start' | 'retry' | 'cancel' | 'approve' | 'reject'>;
}

/**
 * Read-only projection that lets the studio task room render agent, pipeline,
 * and generation work using a single stable contract. Source records remain
 * authoritative; this endpoint does not copy or mutate their state.
 */
export async function listUnifiedTasks(projectId: string): Promise<UnifiedTask[]> {
  const [productionTasks, generationTasks, pipelineRuns] = await Promise.all([
    db('production_run_tasks as task')
      .join('production_runs as run', 'run.id', 'task.run_id')
      .select('task.*', 'run.project_id')
      .where('run.project_id', projectId),
    db('generation_tasks').where({ project_id: projectId }),
    db('pipeline_runs').where({ project_id: projectId }),
  ]);

  return [
    ...productionTasks.map((row) => ({
      id: `production:${row.id}`,
      source: 'production' as const,
      sourceId: row.id as string,
      projectId,
      runId: row.run_id as string,
      title: row.title as string,
      kind: row.kind as string,
      status: mapProductionStatus(row.status as string),
      statusReason: row.status_reason as string | null,
      createdAt: row.create_time as number,
      updatedAt: row.update_time as number,
      actions: productionActions(row.status as string, row.approval_status as string),
    })),
    ...generationTasks.map((row) => ({
      id: `generation:${row.id}`,
      source: 'generation' as const,
      sourceId: row.id as string,
      projectId,
      runId: null,
      title: `${row.type} generation`,
      kind: row.type as string,
      status: mapGenerationStatus(row.status as string),
      statusReason: row.error_message as string | null,
      createdAt: row.create_time as number,
      updatedAt: row.update_time as number,
      actions: generationActions(row.status as string),
    })),
    ...pipelineRuns.map((row) => ({
      id: `pipeline:${row.id}`,
      source: 'pipeline' as const,
      sourceId: row.id as string,
      projectId,
      runId: null,
      title: 'Generation pipeline',
      kind: 'pipeline',
      status: mapPipelineStatus(row.status as string),
      statusReason: row.error_message as string | null,
      createdAt: row.create_time as number,
      updatedAt: row.update_time as number,
      actions: pipelineActions(row.status as string),
    })),
  ].sort((a, b) => b.updatedAt - a.updatedAt);
}

function mapProductionStatus(status: string): UnifiedTaskStatus {
  return status === 'pending' ? 'queued' : status as UnifiedTaskStatus;
}

function mapGenerationStatus(status: string): UnifiedTaskStatus {
  if (status === 'done') return 'succeeded';
  if (status === 'error') return 'failed';
  if (status === 'pending') return 'queued';
  if (status === 'queued' || status === 'running' || status === 'cancelled') return status;
  return 'failed';
}

function mapPipelineStatus(status: string): UnifiedTaskStatus {
  if (status === 'done') return 'succeeded';
  if (status === 'error') return 'failed';
  if (status === 'pending') return 'queued';
  if (status === 'running' || status === 'cancelled') return status;
  return 'failed';
}

function productionActions(status: string, approvalStatus: string): UnifiedTask['actions'] {
  if (status === 'waiting_approval' && approvalStatus === 'pending') return ['approve', 'reject'];
  if (['failed', 'cancelled', 'skipped'].includes(status)) return ['retry'];
  if (['queued', 'running'].includes(status)) return ['cancel'];
  return [];
}

function generationActions(status: string): UnifiedTask['actions'] {
  if (['pending', 'queued', 'running'].includes(status)) return ['cancel'];
  if (['error', 'cancelled'].includes(status)) return ['retry'];
  return [];
}

function pipelineActions(status: string): UnifiedTask['actions'] {
  if (['pending', 'running'].includes(status)) return ['cancel'];
  if (status === 'error') return ['retry'];
  return [];
}
