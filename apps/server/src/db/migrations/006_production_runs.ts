import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('production_runs', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('name').notNullable();
    t.text('source').notNullable();
    t.text('status').notNullable().defaultTo('draft');
    t.json('intent');
    t.json('context');
    t.json('policy');
    t.text('status_reason');
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
    t.integer('started_time');
    t.integer('completed_time');
  });

  await knex.schema.createTable('production_run_tasks', (t) => {
    t.text('id').primary();
    t.text('run_id').notNullable().references('id').inTable('production_runs').onDelete('CASCADE');
    t.text('parent_task_id').references('id').inTable('production_run_tasks').onDelete('SET NULL');
    t.text('kind').notNullable();
    t.text('title').notNullable();
    t.text('status').notNullable().defaultTo('pending');
    t.text('approval_status').notNullable().defaultTo('not_required');
    t.integer('attempt').notNullable().defaultTo(0);
    t.integer('sort_order').notNullable().defaultTo(0);
    t.text('generation_task_id').references('id').inTable('generation_tasks').onDelete('SET NULL');
    t.text('pipeline_run_id').references('id').inTable('pipeline_runs').onDelete('SET NULL');
    t.json('input');
    t.json('output');
    t.text('status_reason');
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
    t.integer('started_time');
    t.integer('completed_time');
  });

  await knex.schema.createTable('production_run_events', (t) => {
    t.text('id').primary();
    t.text('run_id').notNullable().references('id').inTable('production_runs').onDelete('CASCADE');
    t.text('task_id').references('id').inTable('production_run_tasks').onDelete('CASCADE');
    t.text('type').notNullable();
    t.json('payload');
    t.integer('create_time').notNullable();
  });

  await knex.raw('CREATE INDEX IF NOT EXISTS idx_production_runs_project_status ON production_runs(project_id, status)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_production_run_tasks_run_status ON production_run_tasks(run_id, status)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_production_run_events_run_time ON production_run_events(run_id, create_time)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_production_run_events_run_time');
  await knex.raw('DROP INDEX IF EXISTS idx_production_run_tasks_run_status');
  await knex.raw('DROP INDEX IF EXISTS idx_production_runs_project_status');
  await knex.schema.dropTableIfExists('production_run_events');
  await knex.schema.dropTableIfExists('production_run_tasks');
  await knex.schema.dropTableIfExists('production_runs');
}
