import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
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
let scriptId: string;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-storyboard-'));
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
});

afterAll(async () => {
  await db.destroy();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

beforeEach(async () => {
  // Clean tables in dependency order
  await db('storyboards').del();
  await db('scripts').del();
  await db('projects').del();

  // Create a project and script as prerequisites
  const projectRes = await request(app)
    .post('/api/projects')
    .send({ name: 'Storyboard Test Project' });
  projectId = projectRes.body.id;

  const scriptRes = await request(app)
    .post('/api/scripts/import')
    .send({
      projectId,
      title: 'Episode 1',
      content: 'FADE IN: A dark room...',
      episodeNumber: 1,
    });
  scriptId = scriptRes.body.id;
});

describe('Storyboard API', () => {
  const makeStoryboard = () => ({
    scriptId,
    episodeNumber: 1,
    sceneNumber: 1,
    shotType: 'medium' as const,
    cameraAngle: 'eye-level' as const,
    dialogue: 'Hello, world!',
    action: 'Character walks in',
    duration: 5.0,
  });

  describe('POST /api/storyboards', () => {
    it('creates a storyboard and returns 201', async () => {
      const res = await request(app)
        .post('/api/storyboards')
        .send(makeStoryboard())
        .expect(201);

      expect(res.body).toHaveProperty('id');
      expect(res.body.script_id).toBe(scriptId);
      expect(res.body.episode_number).toBe(1);
      expect(res.body.scene_number).toBe(1);
      expect(res.body.shot_type).toBe('medium');
      expect(res.body.dialogue).toBe('Hello, world!');
      expect(res.body.status).toBe('pending');
    });

    it('rejects missing scriptId with 400', async () => {
      const res = await request(app)
        .post('/api/storyboards')
        .send({ episodeNumber: 1, sceneNumber: 1 })
        .expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/storyboards', () => {
    it('lists storyboards by projectId', async () => {
      await request(app).post('/api/storyboards').send(makeStoryboard());
      await request(app)
        .post('/api/storyboards')
        .send({ ...makeStoryboard(), sceneNumber: 2 });

      const res = await request(app)
        .get(`/api/storyboards?projectId=${projectId}`)
        .expect(200);

      expect(res.body).toHaveLength(2);
    });

    it('returns 400 without projectId query param', async () => {
      const res = await request(app).get('/api/storyboards').expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/storyboards/:id', () => {
    it('returns a storyboard by id', async () => {
      const created = await request(app)
        .post('/api/storyboards')
        .send(makeStoryboard());

      const res = await request(app)
        .get(`/api/storyboards/${created.body.id}`)
        .expect(200);

      expect(res.body.dialogue).toBe('Hello, world!');
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request(app)
        .get('/api/storyboards/non-existent-id')
        .expect(404);

      expect(res.body.code).toBe('NOT_FOUND');
    });
  });

  describe('PATCH /api/storyboards/:id', () => {
    it('updates a storyboard dialogue', async () => {
      const created = await request(app)
        .post('/api/storyboards')
        .send(makeStoryboard());

      const res = await request(app)
        .patch(`/api/storyboards/${created.body.id}`)
        .send({ dialogue: 'Updated dialogue', emotion: 'happy' })
        .expect(200);

      expect(res.body.dialogue).toBe('Updated dialogue');
      expect(res.body.emotion).toBe('happy');
    });

    it('returns 404 for non-existent id', async () => {
      await request(app)
        .patch('/api/storyboards/non-existent-id')
        .send({ dialogue: 'Nope' })
        .expect(404);
    });
  });

  describe('DELETE /api/storyboards/:id', () => {
    it('deletes a storyboard', async () => {
      const created = await request(app)
        .post('/api/storyboards')
        .send(makeStoryboard());

      await request(app)
        .delete(`/api/storyboards/${created.body.id}`)
        .expect(200);

      await request(app)
        .get(`/api/storyboards/${created.body.id}`)
        .expect(404);
    });

    it('returns 404 for non-existent id', async () => {
      await request(app)
        .delete('/api/storyboards/non-existent-id')
        .expect(404);
    });
  });

  describe('Full CRUD lifecycle', () => {
    it('create -> list -> get -> update -> delete', async () => {
      // Create
      const createRes = await request(app)
        .post('/api/storyboards')
        .send(makeStoryboard())
        .expect(201);
      const id = createRes.body.id;

      // List
      const listRes = await request(app)
        .get(`/api/storyboards?projectId=${projectId}`)
        .expect(200);
      expect(listRes.body).toHaveLength(1);

      // Get
      const getRes = await request(app)
        .get(`/api/storyboards/${id}`)
        .expect(200);
      expect(getRes.body.shot_type).toBe('medium');

      // Update
      const updateRes = await request(app)
        .patch(`/api/storyboards/${id}`)
        .send({ shotType: 'close-up', status: 'done' })
        .expect(200);
      expect(updateRes.body.shot_type).toBe('close-up');
      expect(updateRes.body.status).toBe('done');

      // Delete
      await request(app).delete(`/api/storyboards/${id}`).expect(200);

      // Verify deleted
      await request(app).get(`/api/storyboards/${id}`).expect(404);
      const finalList = await request(app)
        .get(`/api/storyboards?projectId=${projectId}`)
        .expect(200);
      expect(finalList.body).toHaveLength(0);
    });
  });
});
