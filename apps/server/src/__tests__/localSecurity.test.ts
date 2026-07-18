import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-local-security-'));
  db = knex({
    client: 'better-sqlite3',
    connection: { filename: path.join(tmpDir, 'test.db') },
    useNullAsDefault: true,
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

describe('local single-user HTTP boundary', () => {
  it('rejects a state-changing request from an unconfigured browser origin', async () => {
    const response = await request(app)
      .post('/api/projects')
      .set('Origin', 'https://example.com')
      .send({ name: 'Denied' })
      .expect(403);
    expect(response.body.code).toBe('ORIGIN_FORBIDDEN');
  });

  it('allows configured local origins and omits Provider keys from every response', async () => {
    const created = await request(app)
      .post('/api/providers')
      .set('Origin', 'http://localhost:3013')
      .send({ name: 'Private provider', category: 'text', config: { baseUrl: 'https://example.test/v1', model: 'test' }, apiKey: 'top-secret' })
      .expect(201);

    expect(created.body).not.toHaveProperty('api_key');
    expect(created.body).not.toHaveProperty('apiKey');

    const listed = await request(app).get('/api/providers').expect(200);
    expect(listed.body[0]).not.toHaveProperty('api_key');

    const updated = await request(app)
      .patch(`/api/providers/${created.body.id}`)
      .set('Origin', 'http://localhost:3013')
      .send({ apiKey: 'changed-secret' })
      .expect(200);
    expect(updated.body).not.toHaveProperty('api_key');
    expect(updated.body).not.toHaveProperty('apiKey');

    await request(app).post(`/api/providers/${created.body.id}/reveal-key`).expect(404);
  });
});
