import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { buildProviderConfig } from '../ai/provider-router';

const router = Router();

const createSchema = z.object({
  name: z.string().min(1),
  category: z.enum(['text', 'image', 'video']),
  config: z.record(z.string(), z.unknown()),
  apiKey: z.string().min(1),
  isDefault: z.boolean().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
  apiKey: z.string().min(1).optional(),
  isDefault: z.boolean().optional(),
});

// List providers, optionally filtered by category
router.get('/', async (req, res) => {
  const { category } = req.query;
  let query = db('ai_providers').select('*');
  if (category) {
    query = query.where({ category: String(category) });
  }
  const rows = await query.orderBy('create_time', 'desc');
  // Strip api_key from response to avoid leaking secrets to the frontend
  const safe = rows.map(toSafeProvider);
  ok(res, safe);
});

// Get a single provider (api_key is stripped by default)
router.get('/:id', async (req, res) => {
  const row = await db('ai_providers').where({ id: req.params.id }).first();
  if (!row) {
    fail(res, 'Provider not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, toSafeProvider(row));
});

// Create a new provider
router.post('/', validate(createSchema), async (req, res) => {
  const now = Date.now();

  // If setting as default, clear other defaults in the same category
  if (req.body.isDefault) {
    await db('ai_providers')
      .where({ category: req.body.category, is_default: 1 })
      .update({ is_default: 0 });
  }

  const row = {
    id: uuid(),
    name: req.body.name,
    category: req.body.category,
    config: JSON.stringify(req.body.config),
    api_key: req.body.apiKey,
    is_default: req.body.isDefault ? 1 : 0,
    create_time: now,
  };

  await db('ai_providers').insert(row);
  created(res, toSafeProvider(row));
});

// Update a provider
router.patch('/:id', validate(updateSchema), async (req, res) => {
  const existing = await db('ai_providers').where({ id: req.params.id }).first();
  if (!existing) {
    fail(res, 'Provider not found', 'NOT_FOUND', 404);
    return;
  }

  // If setting as default, clear other defaults in the same category
  if (req.body.isDefault) {
    await db('ai_providers')
      .where({ category: existing.category, is_default: 1 })
      .andWhereNot({ id: req.params.id })
      .update({ is_default: 0 });
  }

  const updates: Record<string, unknown> = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.config !== undefined) updates.config = JSON.stringify(req.body.config);
  if (req.body.apiKey !== undefined) updates.api_key = req.body.apiKey;
  if (req.body.isDefault !== undefined) updates.is_default = req.body.isDefault ? 1 : 0;

  await db('ai_providers').where({ id: req.params.id }).update(updates);
  const updated = await db('ai_providers').where({ id: req.params.id }).first();
  ok(res, toSafeProvider(updated));
});

// Delete a provider
router.delete('/:id', async (req, res) => {
  const deleted = await db('ai_providers').where({ id: req.params.id }).del();
  if (!deleted) {
    fail(res, 'Provider not found', 'NOT_FOUND', 404);
    return;
  }
  ok(res, { deleted: true });
});

// Test connection to a provider
router.post('/:id/test', async (req, res) => {
  const row = await db('ai_providers').where({ id: req.params.id }).first();
  if (!row) {
    fail(res, 'Provider not found', 'NOT_FOUND', 404);
    return;
  }

  const provider = buildProviderConfig(row);

  // OpenAI-compatible providers expose /v1/models. This is a cheap, real
  // connectivity check for text and image providers (including gpt-image-2).
  if ((provider.category === 'text' || provider.category === 'image') && provider.baseUrl) {
    try {
      const baseUrl = provider.baseUrl.replace(/\/+$/, '');
      const url = `${baseUrl}${baseUrl.endsWith('/v1') ? '/models' : '/v1/models'}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
        },
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        fail(res, `Connection failed (${response.status}): ${text}`, 'CONNECTION_FAILED');
        return;
      }

      const payload = (await response.json().catch(() => null)) as { data?: unknown[] } | null;
      ok(res, { connected: true, provider: provider.name, models: payload?.data?.length ?? 0 });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      fail(res, `Connection failed: ${message}`, 'CONNECTION_FAILED');
    }
    return;
  }

  // For image/video providers, just verify the config exists
  ok(res, { connected: true, provider: provider.name, note: 'No test endpoint for this category' });
});

export default router;

function toSafeProvider(row: Record<string, unknown>): Record<string, unknown> {
  const { api_key: _apiKey, apiKey: _camelApiKey, ...safe } = row;
  return safe;
}
