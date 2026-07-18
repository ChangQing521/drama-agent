import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import knex from 'knex';
import path from 'path';
import fs from 'fs';

const TEST_DB_PATH = path.join(__dirname, '__test__.db');

function createTestDb() {
  return knex({
    client: 'better-sqlite3',
    connection: { filename: TEST_DB_PATH },
    useNullAsDefault: true,
    migrations: {
      directory: path.join(__dirname, '..', 'migrations'),
    },
    seeds: {
      directory: path.join(__dirname, '..', 'seeds'),
    },
  });
}

describe('database schema', () => {
  let db: ReturnType<typeof createTestDb>;

  beforeAll(async () => {
    // Clean up any previous test db
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
    db = createTestDb();
    await db.migrate.latest();
  });

  afterAll(async () => {
    await db.destroy();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  const expectedTables = [
    'projects',
    'scripts',
    'characters',
    'scenes',
    'props',
    'storyboards',
    'memories',
    'ai_providers',
    'generation_tasks',
    'pipeline_runs',
    'media_assets',
    'production_runs',
    'production_run_tasks',
    'production_run_events',
    'asset_versions',
    'asset_references',
    'agent_skill_profiles',
    'settings',
  ];

  for (const table of expectedTables) {
    it(`should create table: ${table}`, async () => {
      const exists = await db.schema.hasTable(table);
      expect(exists).toBe(true);
    });
  }

  it('should have exactly 18 tables', async () => {
    const tables = await db.raw(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'knex_%'"
    );
    expect(tables.length).toBe(18);
  });

  it('projects table should have expected columns', async () => {
    const hasColumns = await db.schema.hasColumn('projects', 'id')
      && await db.schema.hasColumn('projects', 'name')
      && await db.schema.hasColumn('projects', 'aspect_ratio')
      && await db.schema.hasColumn('projects', 'create_time');
    expect(hasColumns).toBe(true);
  });

  it('storyboards table should have expected columns', async () => {
    const hasColumns = await db.schema.hasColumn('storyboards', 'id')
      && await db.schema.hasColumn('storyboards', 'script_id')
      && await db.schema.hasColumn('storyboards', 'shot_type')
      && await db.schema.hasColumn('storyboards', 'image_prompt');
    expect(hasColumns).toBe(true);
  });

  it('memories table should have isolation_key index', async () => {
    const indexes = await db.raw("PRAGMA index_list('memories')");
    const hasIndex = indexes.some((idx: { name: string }) =>
      idx.name.includes('isolation_key')
    );
    expect(hasIndex).toBe(true);
  });

  it('seed should insert default settings', async () => {
    await db.seed.run();
    const settings = await db('settings').select('*');
    expect(settings.length).toBe(4);

    const keys = settings.map((s: { key: string }) => s.key);
    expect(keys).toContain('default_aspect_ratio');
    expect(keys).toContain('video_timeout_ms');
    expect(keys).toContain('summary_threshold_messages');
    expect(keys).toContain('summary_threshold_tokens');
  });

  it('seed should be idempotent (onConflict ignore)', async () => {
    await db.seed.run();
    await db.seed.run();
    const settings = await db('settings').select('*');
    expect(settings.length).toBe(4);
  });
});
