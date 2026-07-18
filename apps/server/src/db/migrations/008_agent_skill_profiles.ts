import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('agent_skill_profiles', (t) => {
    t.text('id').primary();
    t.text('name').notNullable();
    t.text('agent_type').notNullable();
    t.text('stage').notNullable();
    t.text('skill_category').notNullable();
    t.text('skill_name').notNullable();
    t.text('provider_id').references('id').inTable('ai_providers').onDelete('SET NULL');
    t.text('model');
    t.json('settings');
    t.integer('is_active').notNullable().defaultTo(1);
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
  });
  await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_skill_profiles_binding ON agent_skill_profiles(agent_type, stage, is_active)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_agent_skill_profiles_binding');
  await knex.schema.dropTableIfExists('agent_skill_profiles');
}
