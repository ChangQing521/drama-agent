import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import knex from 'knex';
import path from 'path';
import fs from 'fs';
import os from 'os';

let tmpDir: string;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-app-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const migrationsDir = path.join(__dirname, '..', 'db', 'migrations');

  const testDb = knex({
    client: 'better-sqlite3',
    connection: { filename: dbPath },
    useNullAsDefault: true,
    migrations: { directory: migrationsDir },
  });
  await testDb.migrate.latest();

  vi.resetModules();
  vi.doMock('../db/knex', () => ({ default: testDb }));
});

afterAll(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

describe('App', () => {
  it('GET /api/health returns ok status', async () => {
    const { app } = await import('../app');
    const { default: request } = await import('supertest');

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.version).toBe('1.0.0');
    expect(res.body.uptime).toBeGreaterThanOrEqual(0);
  });
});
