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

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-project-'));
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
  await db('projects').del();
});

describe('Project API', () => {
  const validProject = {
    name: 'Test Drama',
    description: 'A test drama project',
    aspectRatio: '16:9' as const,
  };

  describe('POST /api/projects', () => {
    it('creates a project and returns 201', async () => {
      const res = await request(app)
        .post('/api/projects')
        .send(validProject)
        .expect(201);

      expect(res.body).toHaveProperty('id');
      expect(res.body.name).toBe('Test Drama');
      expect(res.body.description).toBe('A test drama project');
      expect(res.body.aspect_ratio).toBe('16:9');
    });

    it('rejects missing name with 400', async () => {
      const res = await request(app)
        .post('/api/projects')
        .send({ description: 'no name' })
        .expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('rejects empty name with 400', async () => {
      await request(app)
        .post('/api/projects')
        .send({ name: '' })
        .expect(400);
    });
  });

  describe('GET /api/projects', () => {
    it('returns empty array when no projects exist', async () => {
      const res = await request(app).get('/api/projects').expect(200);
      expect(res.body).toEqual([]);
    });

    it('lists all projects', async () => {
      await request(app).post('/api/projects').send(validProject);
      await request(app).post('/api/projects').send({ name: 'Second Drama' });

      const res = await request(app).get('/api/projects').expect(200);
      expect(res.body).toHaveLength(2);
    });
  });

  describe('GET /api/projects/:id', () => {
    it('returns a project by id', async () => {
      const created = await request(app)
        .post('/api/projects')
        .send(validProject);

      const res = await request(app)
        .get(`/api/projects/${created.body.id}`)
        .expect(200);

      expect(res.body.name).toBe('Test Drama');
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request(app)
        .get('/api/projects/non-existent-id')
        .expect(404);

      expect(res.body.code).toBe('NOT_FOUND');
    });
  });

  describe('PATCH /api/projects/:id', () => {
    it('updates a project name', async () => {
      const created = await request(app)
        .post('/api/projects')
        .send(validProject);

      const res = await request(app)
        .patch(`/api/projects/${created.body.id}`)
        .send({ name: 'Updated Drama' })
        .expect(200);

      expect(res.body.name).toBe('Updated Drama');
    });

    it('returns 404 for non-existent id', async () => {
      await request(app)
        .patch('/api/projects/non-existent-id')
        .send({ name: 'Nope' })
        .expect(404);
    });
  });

  describe('DELETE /api/projects/:id', () => {
    it('deletes a project', async () => {
      const created = await request(app)
        .post('/api/projects')
        .send(validProject);

      await request(app)
        .delete(`/api/projects/${created.body.id}`)
        .expect(200);

      await request(app)
        .get(`/api/projects/${created.body.id}`)
        .expect(404);
    });

    it('returns 404 for non-existent id', async () => {
      await request(app)
        .delete('/api/projects/non-existent-id')
        .expect(404);
    });
  });

  describe('Full CRUD lifecycle', () => {
    it('create -> list -> get -> update -> delete', async () => {
      // Create
      const createRes = await request(app)
        .post('/api/projects')
        .send(validProject)
        .expect(201);
      const id = createRes.body.id;

      // List
      const listRes = await request(app).get('/api/projects').expect(200);
      expect(listRes.body).toHaveLength(1);

      // Get
      const getRes = await request(app).get(`/api/projects/${id}`).expect(200);
      expect(getRes.body.name).toBe('Test Drama');

      // Update
      const updateRes = await request(app)
        .patch(`/api/projects/${id}`)
        .send({ name: 'Updated', description: 'Changed' })
        .expect(200);
      expect(updateRes.body.name).toBe('Updated');
      expect(updateRes.body.description).toBe('Changed');

      // Delete
      await request(app).delete(`/api/projects/${id}`).expect(200);

      // Verify deleted
      await request(app).get(`/api/projects/${id}`).expect(404);
      const finalList = await request(app).get('/api/projects').expect(200);
      expect(finalList.body).toHaveLength(0);
    });
  });
});
