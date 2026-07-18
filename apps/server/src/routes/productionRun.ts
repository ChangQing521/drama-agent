import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate';
import { fail, ok } from '../utils/response';
import {
  createProductionRun,
  getProductionRun,
  listProductionRuns,
  retryProductionTask,
  reviewProductionTask,
  transitionProductionRun,
  transitionProductionTask,
} from '../production/ProductionRunService';
import { productionRunExecutor } from '../production/ProductionRunExecutor';

const router = Router();

const taskSchema = z.object({
  id: z.string().min(1).optional(),
  parentTaskId: z.string().min(1).nullable().optional(),
  kind: z.enum(['agent', 'script', 'director', 'asset', 'storyboard', 'image', 'video', 'pipeline', 'manual']),
  title: z.string().min(1).max(200),
  input: z.record(z.string(), z.unknown()).optional(),
  requiresApproval: z.boolean().optional(),
  generationTaskId: z.string().min(1).nullable().optional(),
  pipelineRunId: z.string().min(1).nullable().optional(),
});

const createSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1).max(200),
  source: z.enum(['manual', 'agent', 'pipeline']).optional(),
  intent: z.record(z.string(), z.unknown()).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  policy: z.record(z.string(), z.unknown()).optional(),
  tasks: z.array(taskSchema).max(200).optional(),
});

const taskStatusSchema = z.object({
  status: z.enum(['queued', 'running', 'waiting_approval', 'succeeded', 'failed', 'skipped', 'cancelled']),
  reason: z.string().max(1000).optional(),
});

router.post('/', validate(createSchema), async (req, res) => {
  try {
    const result = await createProductionRun(req.body);
    ok(res, result, 201);
  } catch (error) {
    handleError(res, error);
  }
});

router.get('/', async (req, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
  if (!projectId) return fail(res, 'projectId is required', 'VALIDATION_ERROR', 400);
  ok(res, await listProductionRuns(projectId));
});

router.get('/:runId', async (req, res) => {
  const runId = readParam(req.params.runId);
  const run = await getProductionRun(runId);
  if (!run) return fail(res, 'Production run not found', 'NOT_FOUND', 404);
  ok(res, run);
});

router.post('/:runId/start', async (req, res) => {
  try {
    const runId = readParam(req.params.runId);
    const run = await getProductionRun(runId);
    if (!run) return fail(res, 'Production run not found', 'NOT_FOUND', 404);
    if (!['draft', 'queued'].includes(run.status as string)) throw new Error(`Production run cannot be started from ${run.status}`);
    productionRunExecutor.start(runId);
    ok(res, { started: true });
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/:runId/cancel', async (req, res) => {
  try {
    await transitionProductionRun(readParam(req.params.runId), 'cancelled', 'Cancelled by user');
    ok(res, { cancelled: true });
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/:runId/tasks/:taskId/status', validate(taskStatusSchema), async (req, res) => {
  try {
    await transitionProductionTask(readParam(req.params.runId), readParam(req.params.taskId), req.body.status, req.body.reason);
    ok(res, { updated: true });
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/:runId/tasks/:taskId/retry', async (req, res) => {
  try {
    await retryProductionTask(readParam(req.params.runId), readParam(req.params.taskId));
    productionRunExecutor.start(readParam(req.params.runId));
    ok(res, { retried: true });
  } catch (error) {
    handleError(res, error);
  }
});

router.post('/:runId/tasks/:taskId/review', validate(z.object({ approval: z.enum(['approved', 'rejected']), reason: z.string().max(1000).optional() })), async (req, res) => {
  try {
    const runId = readParam(req.params.runId);
    await reviewProductionTask(runId, readParam(req.params.taskId), req.body.approval, req.body.reason);
    if (req.body.approval === 'approved') productionRunExecutor.start(runId);
    ok(res, { reviewed: true });
  } catch (error) {
    handleError(res, error);
  }
});

function handleError(res: import('express').Response, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  const status = message.includes('not found') ? 404 : 409;
  fail(res, message, status === 404 ? 'NOT_FOUND' : 'INVALID_STATE', status);
}

function readParam(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

export default router;
