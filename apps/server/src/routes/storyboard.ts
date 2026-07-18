import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { parseStoredIdList, removeStoryboardReferences, syncStoryboardReferences, validateStoryboardReferenceTargets } from '../assets/AssetLineageService';

const router = Router();

const createSchema = z.object({
  scriptId: z.string().min(1),
  episodeNumber: z.number().int().min(1),
  sceneNumber: z.number().int().min(1),
  shotType: z.enum(['close-up', 'medium', 'wide', 'extreme-close', 'over-shoulder']).optional(),
  cameraAngle: z.enum(['eye-level', 'high', 'low', 'dutch', 'bird-eye']).optional(),
  cameraMovement: z.enum(['static', 'pan', 'tilt', 'dolly', 'tracking', 'zoom']).optional(),
  dialogue: z.string().optional(),
  narration: z.string().optional(),
  action: z.string().optional(),
  emotion: z.string().optional(),
  duration: z.number().positive().optional(),
  imagePrompt: z.string().optional(),
  videoPrompt: z.string().optional(),
  characterIds: z.array(z.string()).optional(),
  sceneId: z.string().optional(),
  propIds: z.array(z.string()).optional(),
  canvasPosition: z.object({ x: z.number(), y: z.number() }).optional(),
});

const updateSchema = z.object({
  shotType: z.enum(['close-up', 'medium', 'wide', 'extreme-close', 'over-shoulder']).optional(),
  cameraAngle: z.enum(['eye-level', 'high', 'low', 'dutch', 'bird-eye']).optional(),
  cameraMovement: z.enum(['static', 'pan', 'tilt', 'dolly', 'tracking', 'zoom']).optional(),
  dialogue: z.string().optional(),
  narration: z.string().optional(),
  action: z.string().optional(),
  emotion: z.string().optional(),
  duration: z.number().positive().optional(),
  imagePrompt: z.string().optional(),
  videoPrompt: z.string().optional(),
  imageUrl: z.string().optional(),
  videoUrl: z.string().optional(),
  firstFrameUrl: z.string().optional(),
  lastFrameUrl: z.string().optional(),
  characterIds: z.array(z.string()).optional(),
  sceneId: z.string().optional(),
  propIds: z.array(z.string()).optional(),
  status: z.enum(['pending', 'generating', 'done', 'error']).optional(),
  canvasPosition: z.object({ x: z.number(), y: z.number() }).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

// List storyboards by project (+ optional episode filter)
router.get('/', async (req, res) => {
  const { projectId, episodeNumber } = req.query;
  if (!projectId) {
    fail(res, 'projectId query parameter is required', 'VALIDATION_ERROR');
    return;
  }
  let query = db('storyboards')
    .select('storyboards.*')
    .join('scripts', 'storyboards.script_id', 'scripts.id')
    .where('scripts.project_id', projectId as string);
  if (episodeNumber) {
    query = query.andWhere('storyboards.episode_number', Number(episodeNumber));
  }
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Number(req.query.offset) || 0;
  const storyboards = await query
    .orderBy('storyboards.episode_number')
    .orderBy('storyboards.scene_number')
    .limit(limit)
    .offset(offset);
  ok(res, storyboards);
});

// Create a storyboard
router.post('/', validate(createSchema), async (req, res) => {
  const script = await db('scripts').where({ id: req.body.scriptId }).first();
  if (!script) { fail(res, 'Script not found', 'NOT_FOUND', 404); return; }
  await validateStoryboardReferenceTargets({
    projectId: script.project_id, characterIds: req.body.characterIds || [],
    sceneId: req.body.sceneId || null, propIds: req.body.propIds || [],
  });
  const now = Date.now();
  const storyboard = {
    id: uuid(),
    script_id: req.body.scriptId,
    episode_number: req.body.episodeNumber,
    scene_number: req.body.sceneNumber,
    shot_type: req.body.shotType || null,
    camera_angle: req.body.cameraAngle || null,
    camera_movement: req.body.cameraMovement || null,
    dialogue: req.body.dialogue || null,
    narration: req.body.narration || null,
    action: req.body.action || null,
    emotion: req.body.emotion || null,
    duration: req.body.duration || null,
    image_prompt: req.body.imagePrompt || null,
    video_prompt: req.body.videoPrompt || null,
    image_url: null,
    video_url: null,
    first_frame_url: null,
    last_frame_url: null,
    character_ids: JSON.stringify(req.body.characterIds || []),
    scene_id: req.body.sceneId || null,
    prop_ids: JSON.stringify(req.body.propIds || []),
    status: 'pending',
    canvas_position: req.body.canvasPosition ? JSON.stringify(req.body.canvasPosition) : null,
    metadata: JSON.stringify({}),
    create_time: now,
    update_time: now,
  };
  await db('storyboards').insert(storyboard);
  await syncStoryboardReferences({ projectId: script.project_id, storyboardId: storyboard.id, characterIds: req.body.characterIds || [], sceneId: req.body.sceneId || null, propIds: req.body.propIds || [] });
  created(res, storyboard);
});

// Get a single storyboard
router.get('/:id', async (req, res) => {
  const sb = await db('storyboards').where({ id: req.params.id }).first();
  if (!sb) {
    fail(res, 'Storyboard not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, sb);
});

// Update a storyboard
router.patch('/:id', validate(updateSchema), async (req, res) => {
  const existing = await db('storyboards').where({ id: req.params.id }).first();
  if (!existing) {
    fail(res, 'Storyboard not found', 'NOT_FOUND', 404);
    return;
  }
  const script = await db('scripts').where({ id: existing.script_id }).first();
  if (!script) { fail(res, 'Storyboard script not found', 'NOT_FOUND', 404); return; }
  const characterIds = req.body.characterIds ?? parseStoredIdList(existing.character_ids);
  const sceneId = req.body.sceneId ?? existing.scene_id;
  const propIds = req.body.propIds ?? parseStoredIdList(existing.prop_ids);
  await validateStoryboardReferenceTargets({ projectId: script.project_id, characterIds, sceneId, propIds });
  const updates: Record<string, unknown> = { update_time: Date.now() };
  const fields = [
    'shotType:shot_type', 'cameraAngle:camera_angle', 'cameraMovement:camera_movement',
    'dialogue:dialogue', 'narration:narration', 'action:action', 'emotion:emotion',
    'duration:duration', 'imagePrompt:image_prompt', 'videoPrompt:video_prompt',
    'imageUrl:image_url', 'videoUrl:video_url', 'firstFrameUrl:first_frame_url',
    'lastFrameUrl:last_frame_url', 'sceneId:scene_id', 'status:status',
  ];
  for (const field of fields) {
    const [camel, snake] = field.split(':');
    if (req.body[camel] !== undefined) updates[snake] = req.body[camel];
  }
  if (req.body.characterIds !== undefined) updates.character_ids = JSON.stringify(req.body.characterIds);
  if (req.body.propIds !== undefined) updates.prop_ids = JSON.stringify(req.body.propIds);
  if (req.body.canvasPosition !== undefined) updates.canvas_position = JSON.stringify(req.body.canvasPosition);
  if (req.body.metadata !== undefined) updates.metadata = JSON.stringify(req.body.metadata);
  await db('storyboards').where({ id: req.params.id }).update(updates);
  const updated = await db('storyboards').where({ id: req.params.id }).first();
  await syncStoryboardReferences({ projectId: script.project_id, storyboardId: updated.id, characterIds, sceneId, propIds });
  ok(res, updated);
});

// Delete a storyboard
router.delete('/:id', async (req, res) => {
  const storyboard = await db('storyboards').where({ id: req.params.id }).first();
  if (!storyboard) {
    fail(res, 'Storyboard not found', 'NOT_FOUND', 404);
    return;
  }
  const script = await db('scripts').where({ id: storyboard.script_id }).first();
  if (script) await removeStoryboardReferences(script.project_id, storyboard.id);
  await db('storyboards').where({ id: storyboard.id }).del();
  ok(res, { deleted: true });
});

export default router;
