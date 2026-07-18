import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('asset_versions', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('asset_type').notNullable();
    t.text('asset_id').notNullable();
    t.integer('version_number').notNullable();
    t.integer('is_current').notNullable().defaultTo(1);
    t.text('source_url');
    t.json('snapshot').notNullable();
    t.integer('create_time').notNullable();
  });
  await knex.schema.createTable('asset_references', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('source_type').notNullable();
    t.text('source_id').notNullable();
    t.text('target_type').notNullable();
    t.text('target_id').notNullable();
    t.text('role').notNullable();
    t.json('metadata');
    t.integer('create_time').notNullable();
  });
  await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS idx_asset_versions_identity ON asset_versions(project_id, asset_type, asset_id, version_number)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_asset_references_source ON asset_references(project_id, source_type, source_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_asset_references_target ON asset_references(project_id, target_type, target_id)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_asset_references_target');
  await knex.raw('DROP INDEX IF EXISTS idx_asset_references_source');
  await knex.raw('DROP INDEX IF EXISTS idx_asset_versions_identity');
  await knex.schema.dropTableIfExists('asset_references');
  await knex.schema.dropTableIfExists('asset_versions');
}
