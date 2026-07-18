import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // The original composite index allowed only one inactive profile too. Keep
  // history freely, while enforcing at most one active binding per slot.
  await knex.raw('DROP INDEX IF EXISTS idx_agent_skill_profiles_binding');
  await knex.raw(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_skill_profiles_active_binding ON agent_skill_profiles(agent_type, stage) WHERE is_active = 1',
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_agent_skill_profiles_active_binding');
  await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_skill_profiles_binding ON agent_skill_profiles(agent_type, stage, is_active)');
}
