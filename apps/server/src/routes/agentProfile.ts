import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { created, fail, ok } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();
const schema = z.object({
  name: z.string().min(1).max(120),
  agentType: z.enum(['decision', 'script', 'director', 'storyboard', 'asset', 'supervision']),
  stage: z.enum(['decision', 'execution', 'supervision']),
  skillCategory: z.enum(['decision', 'execution', 'supervision']),
  skillName: z.string().min(1),
  providerId: z.string().min(1).nullable().optional(),
  model: z.string().min(1).nullable().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
});

router.get('/', async (_req, res) => ok(res, await db('agent_skill_profiles').orderBy('update_time', 'desc')));

router.post('/', validate(schema), async (req, res) => {
  const now = Date.now();
  if (req.body.isActive !== false) await db('agent_skill_profiles').where({ agent_type: req.body.agentType, stage: req.body.stage, is_active: 1 }).update({ is_active: 0, update_time: now });
  const row = { id: uuid(), name: req.body.name, agent_type: req.body.agentType, stage: req.body.stage, skill_category: req.body.skillCategory, skill_name: req.body.skillName, provider_id: req.body.providerId ?? null, model: req.body.model ?? null, settings: JSON.stringify(req.body.settings ?? {}), is_active: req.body.isActive === false ? 0 : 1, create_time: now, update_time: now };
  await db('agent_skill_profiles').insert(row);
  created(res, row);
});

router.patch('/:id', validate(schema.partial()), async (req, res) => {
  const existing = await db('agent_skill_profiles').where({ id: req.params.id }).first();
  if (!existing) return fail(res, 'Agent profile not found', 'NOT_FOUND', 404);
  const body = req.body;
  const updates: Record<string, unknown> = { update_time: Date.now() };
  const fields = [['name', 'name'], ['agentType', 'agent_type'], ['stage', 'stage'], ['skillCategory', 'skill_category'], ['skillName', 'skill_name'], ['providerId', 'provider_id'], ['model', 'model']];
  for (const [camel, snake] of fields) if (body[camel] !== undefined) updates[snake] = body[camel];
  if (body.settings !== undefined) updates.settings = JSON.stringify(body.settings);
  if (body.isActive !== undefined) updates.is_active = body.isActive ? 1 : 0;
  const agentType = body.agentType ?? existing.agent_type;
  const stage = body.stage ?? existing.stage;
  const willBeActive = body.isActive === undefined ? existing.is_active === 1 : body.isActive;
  await db.transaction(async (trx) => {
    if (willBeActive) {
      await trx('agent_skill_profiles')
        .where({ agent_type: agentType, stage, is_active: 1 })
        .whereNot({ id: existing.id })
        .update({ is_active: 0, update_time: updates.update_time });
    }
    await trx('agent_skill_profiles').where({ id: existing.id }).update(updates);
  });
  ok(res, await db('agent_skill_profiles').where({ id: existing.id }).first());
});

export default router;
