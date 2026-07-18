import db from '../db/knex';
import { createAgentContext } from '../agents/core/AgentContext';
import { executeAgent } from '../agents/core/AgentOrchestrator';
import { executeAssetTask } from '../agents/executors/AssetExecutor';
import { executeDirectorTask } from '../agents/executors/DirectorExecutor';
import { executeScriptTask } from '../agents/executors/ScriptExecutor';
import { executeStoryboardTask } from '../agents/executors/StoryboardExecutor';
import { submitImageGeneration } from '../ai/imageService';
import { submitVideoGeneration, type VideoReference } from '../ai/videoService';
import { runPipeline, type PipelineStep } from '../canvas/PipelineRunner';
import type { ProductionTaskKind, ProductionTaskStatus } from '@drama-engine/shared';
import type { DecisionTask } from '../agents/core/DecisionAgent';
import {
  attachProductionTaskExternalReference,
  recordProductionTaskOutput,
  transitionProductionRun,
  transitionProductionTask,
} from './ProductionRunService';

interface RunRow { id: string; project_id: string; status: string; }
interface TaskRow {
  id: string;
  run_id: string;
  parent_task_id: string | null;
  kind: ProductionTaskKind;
  title: string;
  status: ProductionTaskStatus;
  approval_status: 'not_required' | 'pending' | 'approved' | 'rejected';
  generation_task_id: string | null;
  pipeline_run_id: string | null;
  input: unknown;
}

export type DispatchOutcome =
  | { type: 'completed'; output: Record<string, unknown> }
  | { type: 'external'; generationTaskId?: string; pipelineRunId?: string };

export type ProductionTaskDispatcher = (task: TaskRow, run: RunRow) => Promise<DispatchOutcome>;

const EXTERNAL_POLL_MS = 1_000;

/**
 * Executes a persisted Production Run one ready task at a time. It never
 * resubmits an external task: a stored generation/pipeline reference is
 * reconciled before any new dispatch is attempted.
 */
export class ProductionRunExecutor {
  private readonly activeRuns = new Set<string>();

  constructor(private readonly dispatch: ProductionTaskDispatcher = dispatchProductionTask) {}

  start(runId: string): void {
    if (this.activeRuns.has(runId)) return;
    this.activeRuns.add(runId);
    void this.advance(runId)
      .catch((error) => console.error(`[ProductionRunExecutor] Run ${runId} crashed:`, error))
      .finally(() => this.activeRuns.delete(runId));
  }

  private async advance(runId: string): Promise<void> {
    let run = await getRun(runId);
    if (!run || ['cancelled', 'completed', 'failed', 'waiting_approval'].includes(run.status)) return;
    if (run.status === 'draft') await transitionProductionRun(runId, 'queued');
    run = await getRun(runId);
    if (run?.status === 'queued') await transitionProductionRun(runId, 'running');

    const tasks = await getTasks(runId);
    if (tasks.length === 0) {
      await transitionProductionRun(runId, 'completed');
      return;
    }

    for (const task of tasks) {
      const currentRun = await getRun(runId);
      if (!currentRun || currentRun.status === 'cancelled') return;

      const parent = task.parent_task_id ? tasks.find((candidate) => candidate.id === task.parent_task_id) : undefined;
      if (parent && !['succeeded', 'skipped'].includes(parent.status)) {
        if (['failed', 'cancelled'].includes(parent.status) && task.status === 'pending') {
          await transitionProductionTask(runId, task.id, 'skipped', `Dependency ${parent.id} did not succeed`);
        }
        continue;
      }

      if (['queued', 'running'].includes(task.status) && (task.generation_task_id || task.pipeline_run_id)) {
        const settled = await reconcileExternalTask(runId, task);
        if (!settled) return this.schedule(runId);
        continue;
      }
      if (!['pending', 'queued'].includes(task.status)) continue;

      try {
        if (task.status === 'pending') await transitionProductionTask(runId, task.id, 'queued');
        await transitionProductionTask(runId, task.id, 'running');
        const outcome = await this.dispatch(task, (await getRun(runId))!);
        if (outcome.type === 'external') {
          await attachProductionTaskExternalReference(runId, task.id, outcome);
          return this.schedule(runId);
        }
        await recordProductionTaskOutput(runId, task.id, outcome.output);
        if (task.approval_status === 'pending') {
          await transitionProductionTask(runId, task.id, 'waiting_approval');
          return;
        }
        await transitionProductionTask(runId, task.id, 'succeeded');
      } catch (error) {
        await transitionProductionTask(runId, task.id, 'failed', toMessage(error));
        return;
      }
    }

    const after = await getRun(runId);
    if (after && ['queued', 'running'].includes(after.status)) this.schedule(runId, 0);
  }

  private schedule(runId: string, delay = EXTERNAL_POLL_MS): void {
    const timer = setTimeout(() => this.start(runId), delay);
    timer.unref?.();
  }
}

async function reconcileExternalTask(runId: string, task: TaskRow): Promise<boolean> {
  if (task.generation_task_id) {
    const generation = await db('generation_tasks').where({ id: task.generation_task_id }).first();
    if (!generation || ['pending', 'queued', 'running'].includes(generation.status)) return false;
    if (generation.status === 'done') {
      await settleExternalSuccess(runId, task, { generationTaskId: generation.id, resultUrl: generation.result_url, lastFrameUrl: generation.last_frame_url });
    } else {
      await transitionProductionTask(runId, task.id, 'failed', generation.error_message || `Generation ended with ${generation.status}`);
    }
    return true;
  }
  if (task.pipeline_run_id) {
    const pipeline = await db('pipeline_runs').where({ id: task.pipeline_run_id }).first();
    if (!pipeline || ['pending', 'running'].includes(pipeline.status)) return false;
    if (pipeline.status === 'done') {
      await settleExternalSuccess(runId, task, { pipelineRunId: pipeline.id, results: parseJson(pipeline.results) });
    } else {
      await transitionProductionTask(runId, task.id, 'failed', pipeline.error_message || `Pipeline ended with ${pipeline.status}`);
    }
    return true;
  }
  return false;
}

async function settleExternalSuccess(runId: string, task: TaskRow, output: Record<string, unknown>): Promise<void> {
  await recordProductionTaskOutput(runId, task.id, output);
  if (task.approval_status === 'pending') await transitionProductionTask(runId, task.id, 'waiting_approval');
  else await transitionProductionTask(runId, task.id, 'succeeded');
}

async function dispatchProductionTask(task: TaskRow, run: RunRow): Promise<DispatchOutcome> {
  const input = parseJson(task.input);
  if (task.kind === 'manual') return { type: 'completed', output: { completedBy: 'local-user' } };
  if (task.kind === 'image') {
    return { type: 'external', generationTaskId: await submitImageGeneration({ projectId: run.project_id, storyboardId: requireString(input, 'storyboardId'), prompt: requireString(input, 'prompt'), aspectRatio: optionalString(input, 'aspectRatio') }) };
  }
  if (task.kind === 'video') {
    return { type: 'external', generationTaskId: await submitVideoGeneration({
      projectId: run.project_id,
      storyboardId: requireString(input, 'storyboardId'),
      prompt: requireString(input, 'prompt'),
      references: (input.references as VideoReference[] | undefined) ?? [],
      ratio: optionalString(input, 'ratio') as '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | '21:9' | 'adaptive' | undefined,
      duration: optionalNumber(input, 'duration'),
      resolution: optionalString(input, 'resolution') as '480p' | '720p' | '1080p' | '4k' | undefined,
      model: optionalString(input, 'model'),
      generateAudio: optionalBoolean(input, 'generateAudio'),
      returnLastFrame: optionalBoolean(input, 'returnLastFrame'),
    }) };
  }
  if (task.kind === 'pipeline') {
    const steps = input.steps;
    if (!Array.isArray(steps)) throw new Error('pipeline task input.steps must be an array');
    const pipeline = await runPipeline(run.project_id, steps as PipelineStep[]);
    return { type: 'external', pipelineRunId: pipeline.pipelineId };
  }
  if (task.kind === 'agent') {
    const result = await executeAgent(createAgentContext(run.project_id, { productionRunId: run.id }), requireString(input, 'userMessage'));
    return { type: 'completed', output: { success: result.success, decision: result.decision, taskResults: result.taskResults, error: result.error } };
  }

  const decisionTask: DecisionTask = {
    id: task.id,
    type: task.kind,
    description: optionalString(input, 'description') || task.title,
    params: isRecord(input.params) ? input.params : input,
  } as DecisionTask;
  const context = createAgentContext(run.project_id, { productionRunId: run.id, productionTaskId: task.id });
  const output = task.kind === 'script' ? await executeScriptTask(context, decisionTask)
    : task.kind === 'director' ? await executeDirectorTask(context, decisionTask)
      : task.kind === 'asset' ? await executeAssetTask(context, decisionTask)
        : await executeStoryboardTask(context, decisionTask);
  return { type: 'completed', output: { output } };
}

async function getRun(runId: string): Promise<RunRow | undefined> {
  return db('production_runs').where({ id: runId }).first() as Promise<RunRow | undefined>;
}

async function getTasks(runId: string): Promise<TaskRow[]> {
  return db('production_run_tasks').where({ run_id: runId }).orderBy('sort_order', 'asc') as Promise<TaskRow[]>;
}

function parseJson(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try { return JSON.parse(value) as Record<string, unknown>; } catch { return {}; }
  }
  return isRecord(value) ? value : {};
}

function requireString(input: Record<string, unknown>, field: string): string {
  const value = input[field];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} must be a non-empty string`);
  return value;
}

function optionalString(input: Record<string, unknown>, field: string): string | undefined {
  return typeof input[field] === 'string' ? input[field] as string : undefined;
}

function optionalNumber(input: Record<string, unknown>, field: string): number | undefined {
  return typeof input[field] === 'number' ? input[field] as number : undefined;
}

function optionalBoolean(input: Record<string, unknown>, field: string): boolean | undefined {
  return typeof input[field] === 'boolean' ? input[field] as boolean : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const productionRunExecutor = new ProductionRunExecutor();
