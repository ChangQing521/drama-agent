import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('media_assets', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('name').notNullable();
    t.text('type').notNullable();
    t.text('url').notNullable();
    t.text('mime_type');
    t.integer('size');
    t.json('metadata');
    t.integer('create_time').notNullable();
  });
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS idx_media_assets_project_id ON media_assets(project_id)',
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_media_assets_project_id');
  await knex.schema.dropTableIfExists('media_assets');
}
