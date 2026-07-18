import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import knex from 'knex';
import path from 'path';
import fs from 'fs';
import os from 'os';
import type { Express } from 'express';
import type { Knex } from 'knex';
import type supertest from 'supertest';

let tmpDir: string;
let app: Express;
let db: Knex;
let request: typeof supertest;
let projectId: string;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-agent-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const migrationsDir = path.join(__dirname, '..', 'db', 'migrations');

  db = knex({
    client: 'better-sqlite3',
    connection: { filename: dbPath },
    useNullAsDefault: true,
    migrations: { directory: migrationsDir },
  });
  await db.migrate.latest();

  vi.resetModules();
  vi.doMock('../db/knex', () => ({ default: db }));

  const appModule = await import('../app');
  app = appModule.app;
  request = ((await import('supertest')) as unknown as { default: typeof supertest }).default;

  // Create a project for the agent tests
  const res = await request(app)
    .post('/api/projects')
    .send({ name: 'Agent Test Project' });
  projectId = res.body.id;
});

afterAll(async () => {
  await db.destroy();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

describe('Agent API', () => {
  describe('POST /api/agent/execute', () => {
    it('returns 202 with sessionId', async () => {
      const res = await request(app)
        .post('/api/agent/execute')
        .send({
          projectId,
          userMessage: 'Generate a storyboard for scene 1',
        })
        .expect(202);

      expect(res.body).toHaveProperty('sessionId');
      expect(res.body.status).toBe('started');
      expect(typeof res.body.sessionId).toBe('string');
      expect(res.body.sessionId.length).toBeGreaterThan(0);
    });

    it('rejects missing projectId with 400', async () => {
      const res = await request(app)
        .post('/api/agent/execute')
        .send({ userMessage: 'Hello' })
        .expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('rejects missing userMessage with 400', async () => {
      const res = await request(app)
        .post('/api/agent/execute')
        .send({ projectId })
        .expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('rejects empty userMessage with 400', async () => {
      await request(app)
        .post('/api/agent/execute')
        .send({ projectId, userMessage: '' })
        .expect(400);
    });

    it('returns unique sessionIds for different requests', async () => {
      const res1 = await request(app)
        .post('/api/agent/execute')
        .send({ projectId, userMessage: 'Task 1' })
        .expect(202);

      const res2 = await request(app)
        .post('/api/agent/execute')
        .send({ projectId, userMessage: 'Task 2' })
        .expect(202);

      expect(res1.body.sessionId).not.toBe(res2.body.sessionId);
    });
  });
});
