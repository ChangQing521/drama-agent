import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_scripts_project_id ON scripts(project_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_characters_project_id ON characters(project_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_scenes_project_id ON scenes(project_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_props_project_id ON props(project_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_storyboards_script_id ON storyboards(script_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_generation_tasks_project_id ON generation_tasks(project_id)');
  await knex.raw('CREATE INDEX IF NOT EXISTS idx_generation_tasks_storyboard_id ON generation_tasks(storyboard_id)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS idx_scripts_project_id');
  await knex.raw('DROP INDEX IF EXISTS idx_characters_project_id');
  await knex.raw('DROP INDEX IF EXISTS idx_scenes_project_id');
  await knex.raw('DROP INDEX IF EXISTS idx_props_project_id');
  await knex.raw('DROP INDEX IF EXISTS idx_storyboards_script_id');
  await knex.raw('DROP INDEX IF EXISTS idx_generation_tasks_project_id');
  await knex.raw('DROP INDEX IF EXISTS idx_generation_tasks_storyboard_id');
}
