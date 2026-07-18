import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('pipeline_runs', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('status').notNullable().defaultTo('pending');
    t.json('steps').notNullable();
    t.json('results').notNullable();
    t.integer('current_index').notNullable().defaultTo(0);
    t.text('current_task_id');
    t.text('error_message');
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
    t.integer('completed_time');
  });

  await knex.raw(
    'CREATE INDEX IF NOT EXISTS idx_pipeline_runs_project_id ON pipeline_runs(project_id)',
  );
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS idx_pipeline_runs_status ON pipeline_runs(status)',
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_pipeline_runs_project_id');
  await knex.raw('DROP INDEX IF EXISTS idx_pipeline_runs_status');
  await knex.schema.dropTableIfExists('pipeline_runs');
}
