import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { validate } from '../middleware/validate';
import { created, fail, ok } from '../utils/response';
import { recordAssetVersion } from '../assets/AssetLineageService';

const router = Router();

const createSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['image', 'video', 'audio']),
  url: z.string().min(1),
  mimeType: z.string().optional(),
  size: z.number().int().nonnegative().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

router.get('/', async (req, res) => {
  if (typeof req.query.projectId !== 'string') {
    fail(res, 'projectId required', 'VALIDATION_ERROR');
    return;
  }
  const rows = await db('media_assets')
    .where({ project_id: req.query.projectId })
    .orderBy('create_time', 'desc');
  ok(res, rows);
});

router.post('/', validate(createSchema), async (req, res) => {
  const row = {
    id: uuid(),
    project_id: req.body.projectId,
    name: req.body.name,
    type: req.body.type,
    url: req.body.url,
    mime_type: req.body.mimeType || null,
    size: req.body.size || null,
    metadata: JSON.stringify(req.body.metadata || {}),
    create_time: Date.now(),
  };
  await db('media_assets').insert(row);
  await recordAssetVersion({ projectId: row.project_id, assetType: 'media', assetId: row.id, snapshot: row, sourceUrl: row.url });
  created(res, row);
});

router.delete('/:id', async (req, res) => {
  const deleted = await db('media_assets').where({ id: req.params.id }).del();
  if (!deleted) {
    fail(res, 'Media asset not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, { deleted: true });
});

export default router;
