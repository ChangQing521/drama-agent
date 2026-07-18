import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('projects', (t) => {
    t.text('id').primary();
    t.text('name').notNullable();
    t.text('description');
    t.text('cover_image');
    t.text('aspect_ratio').defaultTo('16:9');
    t.json('metadata');
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
  });

  await knex.schema.createTable('scripts', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.integer('episode_number').notNullable();
    t.text('title');
    t.text('content').notNullable();
    t.json('structured_data');
    t.text('status').defaultTo('pending');
  });

  await knex.schema.createTable('characters', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('name').notNullable();
    t.text('description');
    t.text('appearance');
    t.text('personality');
    t.text('image_url');
    t.json('metadata');
    t.integer('create_time').notNullable();
  });

  await knex.schema.createTable('scenes', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('name').notNullable();
    t.text('description');
    t.text('image_url');
    t.json('metadata');
    t.integer('create_time').notNullable();
  });

  await knex.schema.createTable('props', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('name').notNullable();
    t.text('description');
    t.text('image_url');
    t.json('metadata');
    t.integer('create_time').notNullable();
  });

  await knex.schema.createTable('storyboards', (t) => {
    t.text('id').primary();
    t.text('script_id').notNullable().references('id').inTable('scripts').onDelete('CASCADE');
    t.integer('episode_number').notNullable();
    t.integer('scene_number').notNullable();
    t.text('shot_type');
    t.text('camera_angle');
    t.text('camera_movement');
    t.text('dialogue');
    t.text('narration');
    t.text('action');
    t.text('emotion');
    t.float('duration');
    t.text('image_prompt');
    t.text('video_prompt');
    t.text('image_url');
    t.text('video_url');
    t.text('first_frame_url');
    t.text('last_frame_url');
    t.json('character_ids');
    t.text('scene_id').references('id').inTable('scenes');
    t.json('prop_ids');
    t.text('status').defaultTo('pending');
    t.json('canvas_position');
    t.json('metadata');
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
  });

  await knex.schema.createTable('memories', (t) => {
    t.text('id').primary();
    t.text('isolation_key').notNullable();
    t.text('type').notNullable();
    t.text('role');
    t.text('name');
    t.text('content').notNullable();
    t.text('embedding');
    t.json('related_message_ids');
    t.integer('summarized').defaultTo(0);
    t.json('canvas_binding');
    t.integer('create_time').notNullable();
    t.index(['isolation_key', 'type']);
  });

  await knex.schema.createTable('ai_providers', (t) => {
    t.text('id').primary();
    t.text('name').notNullable();
    t.text('category').notNullable();
    t.json('config');
    t.text('api_key');
    t.integer('is_default').defaultTo(0);
    t.integer('create_time').notNullable();
  });

  await knex.schema.createTable('generation_tasks', (t) => {
    t.text('id').primary();
    t.text('project_id').notNullable().references('id').inTable('projects').onDelete('CASCADE');
    t.text('storyboard_id').references('id').inTable('storyboards').onDelete('CASCADE');
    t.text('type').notNullable();
    t.text('provider').notNullable();
    t.text('status').defaultTo('pending');
    t.text('external_task_id');
    t.text('result_url');
    t.integer('retry_count').defaultTo(0);
    t.text('error_message');
    t.integer('create_time').notNullable();
    t.integer('update_time').notNullable();
  });

  await knex.schema.createTable('settings', (t) => {
    t.text('key').primary();
    t.text('value');
    t.integer('update_time').notNullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  const tables = [
    'generation_tasks', 'memories', 'storyboards', 'props',
    'scenes', 'characters', 'scripts', 'ai_providers',
    'settings', 'projects',
  ];
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}
