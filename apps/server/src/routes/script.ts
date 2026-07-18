import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();

// --- Schemas ---

const importSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(1).max(500),
  content: z.string().min(1),
  episodeNumber: z.number().int().min(1),
});

const updateSchema = z.object({
  content: z.string().min(1).optional(),
  status: z.enum(['pending', 'imported', 'structured', 'error']).optional(),
  structuredData: z.unknown().optional(),
  title: z.string().min(1).max(500).optional(),
  episodeNumber: z.number().int().min(1).optional(),
});

// --- Routes ---

/**
 * POST /api/scripts/import
 *
 * Import a script: create a new script row linked to a project.
 */
router.post('/import', validate(importSchema), async (req, res) => {
  const { projectId, title, content, episodeNumber } = req.body;

  // Verify the project exists
  const project = await db('projects').where({ id: projectId }).first();
  if (!project) {
    fail(res, 'Project not found', 'NOT_FOUND', 404);
    return;
  }

  const script = {
    id: uuid(),
    project_id: projectId,
    episode_number: episodeNumber,
    title,
    content,
    structured_data: null,
    status: 'imported',
  };

  await db('scripts').insert(script);
  created(res, script);
});

/**
 * GET /api/scripts?projectId=...
 *
 * List scripts for a project, ordered by episode number.
 */
router.get('/', async (req, res) => {
  const { projectId } = req.query;
  if (!projectId) {
    fail(res, 'projectId query parameter is required', 'VALIDATION_ERROR');
    return;
  }
  const scripts = await db('scripts')
    .where({ project_id: projectId as string })
    .orderBy('episode_number');
  ok(res, scripts);
});

/**
 * GET /api/scripts/:id
 *
 * Get a single script by ID.
 */
router.get('/:id', async (req, res) => {
  const script = await db('scripts').where({ id: req.params.id }).first();
  if (!script) {
    fail(res, 'Script not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, script);
});

/**
 * PATCH /api/scripts/:id
 *
 * Update a script's content, status, structuredData, title, or episodeNumber.
 */
router.patch('/:id', validate(updateSchema), async (req, res) => {
  const existing = await db('scripts').where({ id: req.params.id }).first();
  if (!existing) {
    fail(res, 'Script not found', 'NOT_FOUND', 404);
    return;
  }

  const updates: Record<string, unknown> = {};
  if (req.body.content !== undefined) updates.content = req.body.content;
  if (req.body.status !== undefined) updates.status = req.body.status;
  if (req.body.title !== undefined) updates.title = req.body.title;
  if (req.body.episodeNumber !== undefined) updates.episode_number = req.body.episodeNumber;
  if (req.body.structuredData !== undefined) updates.structured_data = JSON.stringify(req.body.structuredData);

  if (Object.keys(updates).length === 0) {
    fail(res, 'No fields to update', 'VALIDATION_ERROR');
    return;
  }

  await db('scripts').where({ id: req.params.id }).update(updates);
  const updated = await db('scripts').where({ id: req.params.id }).first();
  ok(res, updated);
});

/**
 * DELETE /api/scripts/:id
 *
 * Delete a script. Cascading deletes storyboards via FK.
 */
router.delete('/:id', async (req, res) => {
  const deleted = await db('scripts').where({ id: req.params.id }).del();
  if (!deleted) {
    fail(res, 'Script not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, { deleted: true });
});

export default router;
