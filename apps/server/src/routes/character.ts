import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { assertAssetIsDeletable, recordAssetVersion } from '../assets/AssetLineageService';

const router = Router();

const createSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  appearance: z.string().max(2000).optional(),
  personality: z.string().max(2000).optional(),
  imageUrl: z.string().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  appearance: z.string().max(2000).optional(),
  personality: z.string().max(2000).optional(),
  imageUrl: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

router.get('/', async (req, res) => {
  const { projectId } = req.query;
  if (!projectId) { fail(res, 'projectId required', 'VALIDATION_ERROR'); return; }
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Number(req.query.offset) || 0;
  const rows = await db('characters').where({ project_id: projectId as string }).orderBy('create_time', 'desc').limit(limit).offset(offset);
  ok(res, rows);
});

router.post('/', validate(createSchema), async (req, res) => {
  const now = Date.now();
  const row = {
    id: uuid(), project_id: req.body.projectId, name: req.body.name,
    description: req.body.description || null, appearance: req.body.appearance || null,
    personality: req.body.personality || null, image_url: req.body.imageUrl || null,
    metadata: JSON.stringify({}), create_time: now,
  };
  await db('characters').insert(row);
  await recordAssetVersion({ projectId: row.project_id, assetType: 'character', assetId: row.id, snapshot: row, sourceUrl: row.image_url });
  created(res, row);
});

router.get('/:id', async (req, res) => {
  const row = await db('characters').where({ id: req.params.id }).first();
  if (!row) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  ok(res, row);
});

router.patch('/:id', validate(updateSchema), async (req, res) => {
  const existing = await db('characters').where({ id: req.params.id }).first();
  if (!existing) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  const updates: Record<string, unknown> = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (req.body.appearance !== undefined) updates.appearance = req.body.appearance;
  if (req.body.personality !== undefined) updates.personality = req.body.personality;
  if (req.body.imageUrl !== undefined) updates.image_url = req.body.imageUrl;
  if (req.body.metadata !== undefined) updates.metadata = JSON.stringify(req.body.metadata);
  await db('characters').where({ id: req.params.id }).update(updates);
  const updated = await db('characters').where({ id: req.params.id }).first();
  await recordAssetVersion({ projectId: updated.project_id, assetType: 'character', assetId: updated.id, snapshot: updated, sourceUrl: updated.image_url });
  ok(res, updated);
});

router.delete('/:id', async (req, res) => {
  const existing = await db('characters').where({ id: req.params.id }).first();
  if (!existing) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  try { await assertAssetIsDeletable(existing.project_id, 'character', existing.id); }
  catch (error) { fail(res, error instanceof Error ? error.message : String(error), 'ASSET_IN_USE', 409); return; }
  await db('characters').where({ id: existing.id }).del();
  ok(res, { deleted: true });
});

export default router;
