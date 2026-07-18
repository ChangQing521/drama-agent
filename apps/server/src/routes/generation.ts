import { Router } from 'express';
import { z } from 'zod';
import db from '../db/knex';
import { ok, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { submitImageGeneration } from '../ai/imageService';
import {
  submitVideoGeneration,
  submitBatchVideoGeneration,
  getTaskStatus,
  getBatchTaskStatus,
  cancelTask,
  deleteTask,
  listSeedanceTasks,
  reconcileVideoTasks,
} from '../ai/videoService';
import type { VideoReference, BatchVideoStep } from '../ai/videoService';

const router = Router();

// ─── Image Generation ────────────────────────────────────────────────

const imageSchema = z.object({
  projectId: z.string().min(1),
  storyboardId: z.string().min(1),
  prompt: z.string().min(1),
  aspectRatio: z.enum(['16:9', '9:16', '1:1']).optional(),
});

router.post('/image', validate(imageSchema), async (req, res) => {
  const taskId = await submitImageGeneration(req.body);
  ok(res, { taskId }, 202);
});

// ─── Single Video Generation (Seedance 2.0) ─────────────────────────

const videoReferenceSchema = z.object({
  type: z.enum(['scene', 'character', 'prop', 'video', 'audio']),
  assetId: z.string().min(1),
  url: z.string().min(1),
  role: z.enum(['reference_image', 'first_frame', 'last_frame']).optional(),
});

const videoSchema = z.object({
  projectId: z.string().min(1),
  storyboardId: z.string().min(1),
  prompt: z.string().min(1),
  references: z.array(videoReferenceSchema).default([]),
  ratio: z.enum(['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive']).optional(),
  duration: z.number().int().min(-1).max(15).optional(),
  resolution: z.enum(['480p', '720p', '1080p', '4k']).optional(),
  model: z.string().optional(),
  generateAudio: z.boolean().optional(),
  returnLastFrame: z.boolean().optional(),
});

router.post('/video', validate(videoSchema), async (req, res) => {
  const taskId = await submitVideoGeneration({
    projectId: req.body.projectId,
    storyboardId: req.body.storyboardId,
    prompt: req.body.prompt,
    references: req.body.references as VideoReference[],
    ratio: req.body.ratio,
    duration: req.body.duration,
    resolution: req.body.resolution,
    model: req.body.model,
    generateAudio: req.body.generateAudio,
    returnLastFrame: req.body.returnLastFrame,
  });
  ok(res, { taskId }, 202);
});

// ─── Batch Video Generation ─────────────────────────────────────────

const batchVideoStepSchema = z.object({
  storyboardId: z.string().min(1),
  prompt: z.string().min(1),
  references: z.array(videoReferenceSchema).default([]),
  ratio: z.enum(['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive']).optional(),
  duration: z.number().int().min(-1).max(15).optional(),
  resolution: z.enum(['480p', '720p', '1080p', '4k']).optional(),
  model: z.string().optional(),
  generateAudio: z.boolean().optional(),
  returnLastFrame: z.boolean().optional(),
});

const batchVideoSchema = z.object({
  projectId: z.string().min(1),
  steps: z.array(batchVideoStepSchema).min(1).max(50),
});

router.post('/video/batch', validate(batchVideoSchema), async (req, res) => {
  const result = await submitBatchVideoGeneration(
    req.body.projectId,
    req.body.steps as BatchVideoStep[],
  );
  ok(res, result, 202);
});

// ─── Task Status (with remote Seedance query) ───────────────────────

router.get('/tasks/remote', async (req, res) => {
  const pageNum = Math.max(1, Number(req.query.pageNum) || 1);
  const pageSize = Math.min(500, Math.max(1, Number(req.query.pageSize) || 20));
  const taskIds = typeof req.query.taskId === 'string'
    ? [req.query.taskId]
    : Array.isArray(req.query.taskId)
      ? req.query.taskId.map(String)
      : undefined;
  const result = await listSeedanceTasks({
    pageNum,
    pageSize,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    model: typeof req.query.model === 'string' ? req.query.model : undefined,
    taskIds,
  });
  ok(res, result);
});

router.post('/tasks/reconcile', async (_req, res) => {
  ok(res, await reconcileVideoTasks());
});

router.get('/tasks/:id', async (req, res) => {
  try {
    const task = await getTaskStatus(req.params.id);
    ok(res, task);
  } catch {
    fail(res, 'Task not found', 'NOT_FOUND', 404);
  }
});

router.delete('/tasks/:id', async (req, res) => {
  try {
    await deleteTask(req.params.id);
    ok(res, { deleted: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    fail(res, msg, 'DELETE_ERROR', msg === 'Task not found' ? 404 : 409);
  }
});

// ─── Batch Task Status ──────────────────────────────────────────────

const batchStatusSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
});

router.post('/tasks/batch', validate(batchStatusSchema), async (req, res) => {
  const tasks = await getBatchTaskStatus(req.body.ids);
  ok(res, tasks);
});

// ─── Cancel Task ────────────────────────────────────────────────────

router.post('/tasks/:id/cancel', async (req, res) => {
  try {
    await cancelTask(req.params.id);
    ok(res, { cancelled: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    fail(res, msg, 'CANCEL_ERROR');
  }
});

// ─── List Tasks for Project ─────────────────────────────────────────

router.get('/', async (req, res) => {
  const { projectId, type, status } = req.query;
  if (!projectId) {
    fail(res, 'projectId required', 'VALIDATION_ERROR');
    return;
  }

  let query = db('generation_tasks').where({ project_id: projectId as string });
  if (type) query = query.andWhere({ type: type as string });
  if (status) query = query.andWhere({ status: status as string });

  const tasks = await query.orderBy('create_time', 'desc').limit(100);
  ok(res, tasks);
});

export default router;
