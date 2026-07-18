import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import knex from 'knex';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express } from 'express';
import type { Knex } from 'knex';
import type supertest from 'supertest';
import type { AppConfig } from '../config/AppConfig';

let tmpDir: string;
let db: Knex;
let app: Express;
let request: typeof supertest;

const config: AppConfig = {
  server: { host: '127.0.0.1', port: 5679, serveFrontend: false },
  security: { allowedOrigins: ['http://localhost:3013'] },
};

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-task-command-'));
  db = knex({
    client: 'better-sqlite3', connection: { filename: path.join(tmpDir, 'test.db') }, useNullAsDefault: true,
    migrations: { directory: path.join(__dirname, '..', 'db', 'migrations') },
  });
  await db.migrate.latest();
  vi.resetModules();
  vi.doMock('../db/knex', () => ({ default: db }));
  const appModule = await import('../app');
  app = appModule.createApp(config);
  request = ((await import('supertest')) as unknown as { default: typeof supertest }).default;
});

afterAll(async () => {
  await db.destroy();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(async () => {
  await db('generation_tasks').del();
  await db('projects').del();
  await db('projects').insert([
    { id: 'project-1', name: 'Owner', create_time: 1, update_time: 1 },
    { id: 'project-2', name: 'Other', create_time: 1, update_time: 1 },
  ]);
  await db('generation_tasks').insert({
    id: 'image-1', project_id: 'project-1', type: 'image', provider: 'test', status: 'pending',
    request_json: JSON.stringify({ prompt: 'test', aspectRatio: '16:9' }), create_time: 1, update_time: 1,
  });
});

describe('unified task commands', () => {
  it('requires the task to belong to the requested project before cancellation', async () => {
    await request(app)
      .post('/api/tasks/generation/image-1/cancel')
      .send({ projectId: 'project-2' })
      .expect(404);

    await request(app)
      .post('/api/tasks/generation/image-1/cancel')
      .send({ projectId: 'project-1' })
      .expect(200);
    await expect(db('generation_tasks').where({ id: 'image-1' }).first())
      .resolves.toMatchObject({ status: 'cancelled' });
  });
});
