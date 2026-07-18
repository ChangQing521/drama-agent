import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();

const createSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  aspectRatio: z.enum(['16:9', '9:16', '1:1']).optional().default('16:9'),
});

const updateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  coverImage: z.string().optional(),
  aspectRatio: z.enum(['16:9', '9:16', '1:1']).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

// List all projects
router.get('/', async (_req, res) => {
  const projects = await db('projects').select('*').orderBy('update_time', 'desc');
  ok(res, projects);
});

// Create a project
router.post('/', validate(createSchema), async (req, res) => {
  const now = Date.now();
  const project = {
    id: uuid(),
    name: req.body.name,
    description: req.body.description || null,
    cover_image: null,
    aspect_ratio: req.body.aspectRatio,
    metadata: JSON.stringify({}),
    create_time: now,
    update_time: now,
  };
  await db('projects').insert(project);
  created(res, project);
});

// Get a single project
router.get('/:id', async (req, res) => {
  const project = await db('projects').where({ id: req.params.id }).first();
  if (!project) {
    fail(res, 'Project not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, project);
});

// Update a project
router.patch('/:id', validate(updateSchema), async (req, res) => {
  const existing = await db('projects').where({ id: req.params.id }).first();
  if (!existing) {
    fail(res, 'Project not found', 'NOT_FOUND', 404);
    return;
  }
  const updates: Record<string, unknown> = { update_time: Date.now() };
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (req.body.coverImage !== undefined) updates.cover_image = req.body.coverImage;
  if (req.body.aspectRatio !== undefined) updates.aspect_ratio = req.body.aspectRatio;
  if (req.body.metadata !== undefined) updates.metadata = JSON.stringify(req.body.metadata);
  await db('projects').where({ id: req.params.id }).update(updates);
  const updated = await db('projects').where({ id: req.params.id }).first();
  ok(res, updated);
});

// Delete a project
router.delete('/:id', async (req, res) => {
  const deleted = await db('projects').where({ id: req.params.id }).del();
  if (!deleted) {
    fail(res, 'Project not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, { deleted: true });
});

export default router;
