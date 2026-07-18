import type { Knex } from 'knex';

export async function seed(knex: Knex): Promise<void> {
  await knex('settings').insert([
    { key: 'default_aspect_ratio', value: '16:9', update_time: Date.now() },
    { key: 'video_timeout_ms', value: '172800000', update_time: Date.now() },
    { key: 'summary_threshold_messages', value: '20', update_time: Date.now() },
    { key: 'summary_threshold_tokens', value: '4000', update_time: Date.now() },
  ]).onConflict('key').ignore();
}
