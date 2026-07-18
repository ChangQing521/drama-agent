import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { submitImageGeneration } from '../ai/imageService';
import { submitVideoGeneration, type VideoReference } from '../ai/videoService';
import { emitEvent } from '../utils/socket-emit';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PipelineStep {
  storyboardId: string;
  type: 'image' | 'video';
  prompt: string;
  aspectRatio?: string;
}

export interface PipelineStepResult {
  storyboardId: string;
  type: 'image' | 'video';
  taskId: string;
  resultUrl: string | null;
  referenceUrl: string | null;
  lastFrameUrl: string | null;
}

export interface PipelineRunResult {
  pipelineId: string;
  status: 'pending' | 'running' | 'done' | 'error' | 'cancelled';
  steps: PipelineStepResult[];
}

interface PipelineRow {
  id: string;
  project_id: string;
  status: string;
  steps: unknown;
  results: unknown;
  current_index: number;
  current_task_id: string | null;
}

interface GenerationTaskRow {
  id: string;
  status: string;
  result_url: string | null;
  result_url_remote: string | null;
  last_frame_url: string | null;
  error_message: string | null;
}

const ACTIVE_TASK_STATUSES = new Set(['pending', 'running', 'queued']);
const TASK_POLL_INTERVAL_MS = 1_000;
const TASK_WAIT_TIMEOUT_MS = 48 * 60 * 60 * 1000 + 5 * 60 * 1000;
const activePipelines = new Set<string>();

// ---------------------------------------------------------------------------
// Pipeline lifecycle
// ---------------------------------------------------------------------------

/**
 * Create a persisted pipeline and start it in the background.
 *
 * The HTTP request returns immediately. Each generation task is awaited by
 * the background runner before the next step is submitted.
 */
export async function runPipeline(
  projectId: string,
  steps: PipelineStep[],
): Promise<PipelineRunResult> {
  const pipelineId = uuid();
  const now = Date.now();

  await db('pipeline_runs').insert({
    id: pipelineId,
    project_id: projectId,
    status: 'pending',
    steps: JSON.stringify(steps),
    results: JSON.stringify([]),
    current_index: 0,
    current_task_id: null,
    create_time: now,
    update_time: now,
  });

  emitEvent('pipeline:start', { pipelineId, totalSteps: steps.length });
  startPipeline(pipelineId, false);

  return { pipelineId, status: 'pending', steps: [] };
}

/**
 * Resume pipelines that were active when the server stopped.
 */
export async function resumePipelines(): Promise<void> {
  const pipelines = await db('pipeline_runs')
    .whereIn('status', ['pending', 'running'])
    .orderBy('create_time', 'asc');

  for (const pipeline of pipelines) {
    const steps = parseJson<PipelineStep[]>(pipeline.steps, []);
    emitEvent('pipeline:start', { pipelineId: pipeline.id, totalSteps: steps.length });
    startPipeline(pipeline.id, true);
  }
}

function startPipeline(pipelineId: string, resumed: boolean): void {
  if (activePipelines.has(pipelineId)) return;
  activePipelines.add(pipelineId);
  void executePipeline(pipelineId, resumed)
    .catch((error) => console.error(`[PipelineRunner] Pipeline ${pipelineId} crashed:`, error))
    .finally(() => activePipelines.delete(pipelineId));
}

/** Cancelling stops orchestration; already-submitted generation tasks retain
 * their own lifecycle and may be cancelled separately from the task room. */
export async function cancelPipeline(pipelineId: string): Promise<void> {
  const changed = await db('pipeline_runs')
    .where({ id: pipelineId })
    .whereIn('status', ['pending', 'running'])
    .update({ status: 'cancelled', error_message: 'Cancelled by user', update_time: Date.now() });
  if (changed === 0) throw new Error('Only an active pipeline can be cancelled');
  emitEvent('pipeline:cancelled', { pipelineId });
}

/** Retry creates a fresh pipeline so the failed run remains inspectable. */
export async function retryPipeline(pipelineId: string): Promise<PipelineRunResult> {
  const pipeline = await getPipeline(pipelineId);
  if (!pipeline) throw new Error('Pipeline not found');
  if (!['error', 'cancelled'].includes(pipeline.status)) {
    throw new Error('Only a failed or cancelled pipeline can be retried');
  }
  const steps = parseJson<PipelineStep[]>(pipeline.steps, []);
  if (steps.length === 0) throw new Error('Pipeline cannot be retried because it has no steps');
  return runPipeline(pipeline.project_id, steps);
}

async function executePipeline(pipelineId: string, resumed: boolean): Promise<void> {
  let pipeline: PipelineRow | undefined;

  try {
    pipeline = await getPipeline(pipelineId);
    if (!pipeline) return;
    if (pipeline.status === 'cancelled') return;

    const steps = parseJson<PipelineStep[]>(pipeline.steps, []);
    const results = parseJson<PipelineStepResult[]>(pipeline.results, []);
    let currentIndex = Number.isInteger(pipeline.current_index)
      ? pipeline.current_index
      : results.length;
    let currentTaskId = pipeline.current_task_id;

    await updatePipeline(pipelineId, {
      status: 'running',
      error_message: null,
      update_time: Date.now(),
    });

    if (resumed && results.length >= steps.length) {
      await finishPipeline(pipelineId, results);
      return;
    }

    for (let index = currentIndex; index < steps.length; index++) {
      await assertPipelineActive(pipelineId);
      const step = steps[index];
      let taskId = currentTaskId;

      // If the process stopped after the task was persisted but before it
      // finished, keep waiting on that task instead of submitting a duplicate.
      if (!taskId) {
        taskId = await submitStep(pipeline.project_id, step, results[index - 1]);
        currentTaskId = taskId;
        await updatePipeline(pipelineId, {
          status: 'running',
          current_index: index,
          current_task_id: taskId,
          update_time: Date.now(),
        });
      }

      const task = await waitForTask(taskId, pipelineId);
      await assertPipelineActive(pipelineId);
      if (task.status !== 'done') {
        throw new Error(
          `Pipeline step ${index} task ${taskId} failed: ${task.error_message || task.status}`,
        );
      }

      const result: PipelineStepResult = {
        storyboardId: step.storyboardId,
        type: step.type,
        taskId,
        resultUrl: task.result_url,
        referenceUrl: task.result_url_remote || task.result_url,
        lastFrameUrl: task.last_frame_url,
      };
      results.push(result);

      await updatePipeline(pipelineId, {
        status: 'running',
        current_index: index + 1,
        current_task_id: null,
        results: JSON.stringify(results),
        update_time: Date.now(),
      });

      emitEvent('pipeline:step', {
        pipelineId,
        index,
        step,
        taskId,
        resultUrl: result.resultUrl,
        lastFrameUrl: result.lastFrameUrl,
      });

      currentIndex = index + 1;
      currentTaskId = null;
    }

    await finishPipeline(pipelineId, results);
  } catch (err) {
    if (err instanceof PipelineCancelledError) return;
    const current = await getPipeline(pipelineId).catch(() => undefined);
    if (current?.status === 'cancelled') return;
    const message = err instanceof Error ? err.message : String(err);
    const index = pipeline?.current_index ?? 0;

    await updatePipeline(pipelineId, {
      status: 'error',
      error_message: message,
      update_time: Date.now(),
    }).catch((updateError) => {
      console.error(`[PipelineRunner] Failed to persist pipeline error ${pipelineId}:`, updateError);
    });

    emitEvent('pipeline:error', { pipelineId, index, error: message });
    console.error(`[PipelineRunner] Pipeline ${pipelineId} failed:`, message);
  }
}

async function submitStep(
  projectId: string,
  step: PipelineStep,
  previous: PipelineStepResult | undefined,
): Promise<string> {
  if (step.type === 'image') {
    return submitImageGeneration({
      projectId,
      storyboardId: step.storyboardId,
      prompt: step.prompt,
      aspectRatio: step.aspectRatio,
    });
  }

  return submitVideoGeneration({
    projectId,
    storyboardId: step.storyboardId,
    prompt: step.prompt,
    references: buildStepReferences(previous),
    ratio: step.aspectRatio,
  });
}

/**
 * Use the previous step's complete result as a Seedance 2.0 multimodal
 * reference. Images are scene references and videos are video references;
 * neither is sent as first/last-frame mode.
 */
export function buildStepReferences(previous: PipelineStepResult | undefined): VideoReference[] {
  if (!previous) return [];

  const url = previous.referenceUrl || previous.resultUrl;
  if (!url) return [];

  return [{
    type: previous.type === 'video' ? 'video' : 'scene',
    assetId: `${previous.taskId}-reference`,
    url,
  }];
}

async function waitForTask(taskId: string, pipelineId: string): Promise<GenerationTaskRow> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < TASK_WAIT_TIMEOUT_MS) {
    const pipeline = await getPipeline(pipelineId);
    if (!pipeline || pipeline.status === 'cancelled') throw new PipelineCancelledError();
    const task = await db('generation_tasks')
      .select(
        'id',
        'status',
        'result_url',
        'result_url_remote',
        'last_frame_url',
        'error_message',
      )
      .where({ id: taskId })
      .first() as GenerationTaskRow | undefined;

    if (!task) throw new Error(`Generation task not found: ${taskId}`);
    if (task.status === 'done') return task;
    if (!ACTIVE_TASK_STATUSES.has(task.status)) return task;

    await new Promise((resolve) => setTimeout(resolve, TASK_POLL_INTERVAL_MS));
  }

  throw new Error(`Timed out waiting for generation task ${taskId}`);
}

async function assertPipelineActive(pipelineId: string): Promise<void> {
  const pipeline = await getPipeline(pipelineId);
  if (!pipeline || pipeline.status === 'cancelled') throw new PipelineCancelledError();
}

class PipelineCancelledError extends Error {}

async function getPipeline(pipelineId: string): Promise<PipelineRow | undefined> {
  return db('pipeline_runs').where({ id: pipelineId }).first() as Promise<PipelineRow | undefined>;
}

async function updatePipeline(
  pipelineId: string,
  values: Record<string, unknown>,
): Promise<void> {
  await db('pipeline_runs').where({ id: pipelineId }).update(values);
}

async function finishPipeline(pipelineId: string, results: PipelineStepResult[]): Promise<void> {
  await updatePipeline(pipelineId, {
    status: 'done',
    current_index: results.length,
    current_task_id: null,
    results: JSON.stringify(results),
    error_message: null,
    completed_time: Date.now(),
    update_time: Date.now(),
  });
  emitEvent('pipeline:done', { pipelineId, steps: results });
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value == null ? fallback : value as T;
}
