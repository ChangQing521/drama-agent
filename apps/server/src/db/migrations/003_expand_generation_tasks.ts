import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('generation_tasks', (t) => {
    t.text('provider_id');
    t.text('model');
    t.text('remote_status');
    t.json('request_json');
    t.json('response_json');
    t.text('error_code');
    t.text('result_url_remote');
    t.text('last_frame_url');
    t.integer('usage_tokens');
    t.integer('completed_time');
  });

  await knex.raw(
    'CREATE INDEX IF NOT EXISTS idx_generation_tasks_external_id ON generation_tasks(external_task_id)',
  );
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS idx_generation_tasks_status ON generation_tasks(status)',
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_generation_tasks_external_id');
  await knex.raw('DROP INDEX IF EXISTS idx_generation_tasks_status');

  await knex.schema.alterTable('generation_tasks', (t) => {
    t.dropColumns(
      'provider_id',
      'model',
      'remote_status',
      'request_json',
      'response_json',
      'error_code',
      'result_url_remote',
      'last_frame_url',
      'usage_tokens',
      'completed_time',
    );
  });
}
