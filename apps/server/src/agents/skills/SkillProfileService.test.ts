import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../../__tests__/setup';

let db: Knex;
let tmpDir: string;
let resolveSkillProfile: typeof import('./SkillProfileService').resolveSkillProfile;

describe('SkillProfileService', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    await db('ai_providers').insert({ id: 'text-1', name: 'Text provider', category: 'text', config: JSON.stringify({ baseUrl: 'https://example.test/v1', model: 'default-model' }), api_key: 'secret', is_default: 1, create_time: 1 });
    vi.doMock('../../db/knex', () => ({ default: db }));
    ({ resolveSkillProfile } = await import('./SkillProfileService'));
  });
  afterEach(async () => destroyTestDb(db, tmpDir));

  it('uses an active profile to bind a skill and model without changing the provider default', async () => {
    await db('agent_skill_profiles').insert({ id: 'profile-1', name: 'Asset executor', agent_type: 'asset', stage: 'execution', skill_category: 'execution', skill_name: 'asset_execution', provider_id: 'text-1', model: 'profile-model', is_active: 1, create_time: 1, update_time: 1 });
    const profile = await resolveSkillProfile('asset', 'execution');
    expect(profile).toMatchObject({ profileId: 'profile-1', provider: { id: 'text-1', model: 'profile-model' }, skill: { name: 'asset_execution' } });
  });

  it('keeps multiple inactive profile revisions while allowing only one active binding', async () => {
    const base = { agent_type: 'asset', stage: 'execution', skill_category: 'execution', skill_name: 'asset_execution', provider_id: 'text-1', create_time: 1, update_time: 1 };
    await db('agent_skill_profiles').insert([
      { ...base, id: 'inactive-1', name: 'Old profile', is_active: 0 },
      { ...base, id: 'inactive-2', name: 'Older profile', is_active: 0 },
      { ...base, id: 'active-1', name: 'Current profile', is_active: 1 },
    ]);
    await expect(db('agent_skill_profiles').insert({ ...base, id: 'active-2', name: 'Duplicate active', is_active: 1 }))
      .rejects.toThrow();
  });
});
