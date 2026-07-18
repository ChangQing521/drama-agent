import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { emitEvent } from '../utils/socket-emit';
import type {
  ApprovalStatus,
  ProductionRunInput,
  ProductionRunStatus,
  ProductionTaskStatus,
} from '@drama-engine/shared';

type JsonRecord = Record<string, unknown>;

const RUN_TRANSITIONS: Record<ProductionRunStatus, ProductionRunStatus[]> = {
  draft: ['queued', 'cancelled'],
  queued: ['running', 'blocked', 'cancelled'],
  running: ['waiting_approval', 'blocked', 'failed', 'completed', 'cancelled', 'queued'],
  waiting_approval: ['queued', 'running', 'blocked', 'failed', 'completed', 'cancelled'],
  blocked: ['queued', 'cancelled'],
  failed: ['queued', 'cancelled'],
  completed: [],
  cancelled: ['queued'],
};

const TASK_TRANSITIONS: Record<ProductionTaskStatus, ProductionTaskStatus[]> = {
  pending: ['queued', 'skipped', 'cancelled'],
  queued: ['running', 'waiting_approval', 'failed', 'cancelled'],
  running: ['waiting_approval', 'succeeded', 'failed', 'cancelled', 'queued'],
  waiting_approval: ['queued', 'succeeded', 'failed', 'cancelled'],
  succeeded: [],
  failed: ['queued', 'cancelled'],
  skipped: ['queued'],
  cancelled: ['queued'],
};

export async function createProductionRun(input: ProductionRunInput): Promise<{ id: string }> {
  const id = uuid();
  const now = Date.now();
  const startsAwaitingReview = (input.tasks ?? []).length > 0
    && (input.tasks ?? []).every((task) => task.kind === 'manual' && task.requiresApproval);
  await db.transaction(async (trx) => {
    await trx('production_runs').insert({
      id,
      project_id: input.projectId,
      name: input.name,
      source: input.source ?? 'manual',
      status: startsAwaitingReview ? 'waiting_approval' : 'draft',
      intent: stringifyJson(input.intent),
      context: stringifyJson(input.context),
      policy: stringifyJson(input.policy),
      create_time: now,
      update_time: now,
    });

    for (const [sortOrder, task] of (input.tasks ?? []).entries()) {
      await trx('production_run_tasks').insert({
        id: task.id ?? uuid(),
        run_id: id,
        parent_task_id: task.parentTaskId ?? null,
        kind: task.kind,
        title: task.title,
        status: startsAwaitingReview ? 'waiting_approval' : 'pending',
        approval_status: task.requiresApproval ? 'pending' : 'not_required',
        sort_order: sortOrder,
        generation_task_id: task.generationTaskId ?? null,
        pipeline_run_id: task.pipelineRunId ?? null,
        input: stringifyJson(task.input),
        create_time: now,
        update_time: now,
      });
    }
    await appendEvent(trx, id, null, 'run.created', { taskCount: input.tasks?.length ?? 0, status: startsAwaitingReview ? 'waiting_approval' : 'draft' });
  });
  emitEvent('production:run-created', { runId: id, projectId: input.projectId });
  return { id };
}

export async function getProductionRun(runId: string): Promise<Record<string, unknown> | undefined> {
  const run = await db('production_runs').where({ id: runId }).first();
  if (!run) return undefined;
  const [tasks, events] = await Promise.all([
    db('production_run_tasks').where({ run_id: runId }).orderBy('sort_order', 'asc'),
    db('production_run_events').where({ run_id: runId }).orderBy('create_time', 'asc'),
  ]);
  return { ...normalizeRow(run), tasks: tasks.map(normalizeRow), events: events.map(normalizeRow) };
}

export async function listProductionRuns(projectId: string): Promise<Record<string, unknown>[]> {
  const rows = await db('production_runs').where({ project_id: projectId }).orderBy('update_time', 'desc');
  return rows.map(normalizeRow);
}

export async function transitionProductionRun(
  runId: string,
  nextStatus: ProductionRunStatus,
  reason?: string,
): Promise<void> {
  const run = await db('production_runs').where({ id: runId }).first();
  if (!run) throw new Error('Production run not found');
  const currentStatus = run.status as ProductionRunStatus;
  assertTransition(RUN_TRANSITIONS, currentStatus, nextStatus, 'production run');
  const now = Date.now();
  await db.transaction(async (trx) => {
    await trx('production_runs').where({ id: runId }).update({
      status: nextStatus,
      status_reason: reason ?? null,
      started_time: nextStatus === 'running' && !run.started_time ? now : run.started_time,
      completed_time: ['completed', 'failed', 'cancelled'].includes(nextStatus) ? now : null,
      update_time: now,
    });
    await appendEvent(trx, runId, null, 'run.status-changed', { from: currentStatus, to: nextStatus, reason });
  });
  emitEvent('production:run-status', { runId, status: nextStatus, reason });
}

export async function transitionProductionTask(
  runId: string,
  taskId: string,
  nextStatus: ProductionTaskStatus,
  reason?: string,
): Promise<void> {
  const task = await db('production_run_tasks').where({ id: taskId, run_id: runId }).first();
  if (!task) throw new Error('Production run task not found');
  const currentStatus = task.status as ProductionTaskStatus;
  assertTransition(TASK_TRANSITIONS, currentStatus, nextStatus, 'production task');
  const now = Date.now();
  await db.transaction(async (trx) => {
    await trx('production_run_tasks').where({ id: taskId }).update({
      status: nextStatus,
      status_reason: reason ?? null,
      started_time: nextStatus === 'running' && !task.started_time ? now : task.started_time,
      completed_time: ['succeeded', 'failed', 'skipped', 'cancelled'].includes(nextStatus) ? now : null,
      update_time: now,
    });
    await appendEvent(trx, runId, taskId, 'task.status-changed', { from: currentStatus, to: nextStatus, reason });
  });
  await reconcileProductionRun(runId);
  emitEvent('production:task-status', { runId, taskId, status: nextStatus, reason });
}

export async function reviewProductionTask(
  runId: string,
  taskId: string,
  approvalStatus: Extract<ApprovalStatus, 'approved' | 'rejected'>,
  reason?: string,
): Promise<void> {
  const task = await db('production_run_tasks').where({ id: taskId, run_id: runId }).first();
  if (!task) throw new Error('Production run task not found');
  if (task.approval_status !== 'pending') throw new Error('Task does not require an outstanding approval');
  const nextStatus: ProductionTaskStatus = approvalStatus === 'approved' ? 'succeeded' : 'failed';
  const now = Date.now();
  await db.transaction(async (trx) => {
    await trx('production_run_tasks').where({ id: taskId }).update({
      approval_status: approvalStatus,
      status: nextStatus,
      status_reason: reason ?? null,
      completed_time: now,
      update_time: now,
    });
    await appendEvent(trx, runId, taskId, 'task.reviewed', { approvalStatus, reason });
  });
  await reconcileProductionRun(runId);
  emitEvent('production:task-reviewed', { runId, taskId, approvalStatus, reason });
}

export async function retryProductionTask(runId: string, taskId: string): Promise<void> {
  const task = await db('production_run_tasks').where({ id: taskId, run_id: runId }).first();
  if (!task) throw new Error('Production run task not found');
  if (!['failed', 'cancelled', 'skipped'].includes(task.status)) throw new Error('Only a terminal unsuccessful task can be retried');
  const now = Date.now();
  await db.transaction(async (trx) => {
    await trx('production_run_tasks').where({ id: taskId }).update({
      status: 'queued',
      approval_status: task.approval_status === 'rejected' ? 'pending' : task.approval_status,
      attempt: Number(task.attempt) + 1,
      status_reason: null,
      completed_time: null,
      update_time: now,
    });
    await appendEvent(trx, runId, taskId, 'task.retried', { attempt: Number(task.attempt) + 1 });
  });
  await reconcileProductionRun(runId);
  emitEvent('production:task-retried', { runId, taskId });
}

/** Persist an execution result before its terminal or approval-gated state is set. */
export async function recordProductionTaskOutput(
  runId: string,
  taskId: string,
  output: Record<string, unknown>,
): Promise<void> {
  const task = await db('production_run_tasks').where({ id: taskId, run_id: runId }).first();
  if (!task) throw new Error('Production run task not found');
  await db.transaction(async (trx) => {
    await trx('production_run_tasks').where({ id: taskId }).update({ output: JSON.stringify(output), update_time: Date.now() });
    await appendEvent(trx, runId, taskId, 'task.output-recorded', { output });
  });
}

/** Link a persisted run task to an already-submitted external task. */
export async function attachProductionTaskExternalReference(
  runId: string,
  taskId: string,
  reference: { generationTaskId?: string; pipelineRunId?: string },
): Promise<void> {
  const task = await db('production_run_tasks').where({ id: taskId, run_id: runId }).first();
  if (!task) throw new Error('Production run task not found');
  await db.transaction(async (trx) => {
    await trx('production_run_tasks').where({ id: taskId }).update({
      generation_task_id: reference.generationTaskId ?? null,
      pipeline_run_id: reference.pipelineRunId ?? null,
      update_time: Date.now(),
    });
    await appendEvent(trx, runId, taskId, 'task.external-submitted', reference);
  });
}

/** Recover runs left active by a server restart without silently re-executing work. */
export async function recoverProductionRuns(): Promise<string[]> {
  const active = await db('production_runs').whereIn('status', ['queued', 'running', 'waiting_approval']);
  const recovered: string[] = [];
  for (const run of active) {
    if (run.status === 'waiting_approval') continue;
    const now = Date.now();
    await db.transaction(async (trx) => {
      await trx('production_runs').where({ id: run.id }).update({
        status: 'queued',
        status_reason: 'Recovered after server restart; ready to resume',
        update_time: now,
      });
      await trx('production_run_tasks')
        .where({ run_id: run.id, status: 'running' })
        .whereNull('generation_task_id')
        .whereNull('pipeline_run_id')
        .update({ status: 'queued', status_reason: 'Recovered after server restart', update_time: now });
      await appendEvent(trx, run.id, null, 'run.recovered', { previousStatus: run.status });
    });
    recovered.push(run.id);
    emitEvent('production:run-recovered', { runId: run.id });
  }
  return recovered;
}

async function reconcileProductionRun(runId: string): Promise<void> {
  const [run, tasks] = await Promise.all([
    db('production_runs').where({ id: runId }).first(),
    db('production_run_tasks').where({ run_id: runId }),
  ]);
  if (!run || ['cancelled', 'completed'].includes(run.status)) return;
  const statuses = tasks.map((task) => task.status as ProductionTaskStatus);
  const next = statuses.some((status) => status === 'failed')
    ? 'failed'
    : statuses.some((status) => status === 'waiting_approval')
      ? 'waiting_approval'
      : statuses.length > 0 && statuses.every((status) => ['succeeded', 'skipped'].includes(status))
        ? 'completed'
        : statuses.some((status) => ['queued', 'running'].includes(status))
          ? 'running'
          : 'queued';
  if (next !== run.status && RUN_TRANSITIONS[run.status as ProductionRunStatus].includes(next as ProductionRunStatus)) {
    await transitionProductionRun(runId, next as ProductionRunStatus);
  }
}

function assertTransition<T extends string>(table: Record<T, T[]>, current: T, next: T, entity: string): void {
  if (!table[current]?.includes(next)) throw new Error(`Cannot transition ${entity} from ${current} to ${next}`);
}

async function appendEvent(
  trx: typeof db,
  runId: string,
  taskId: string | null,
  type: string,
  payload: JsonRecord,
): Promise<void> {
  await trx('production_run_events').insert({ id: uuid(), run_id: runId, task_id: taskId, type, payload: JSON.stringify(payload), create_time: Date.now() });
}

function stringifyJson(value: unknown): string | null {
  return value == null ? null : JSON.stringify(value);
}

function normalizeRow(row: Record<string, unknown>): Record<string, unknown> {
  const normalized = { ...row };
  for (const field of ['intent', 'context', 'policy', 'input', 'output', 'payload']) {
    if (typeof normalized[field] === 'string') {
      try { normalized[field] = JSON.parse(normalized[field] as string); } catch { /* keep malformed historic data */ }
    }
  }
  return normalized;
}
