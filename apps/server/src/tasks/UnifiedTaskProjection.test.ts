import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../__tests__/setup';

let db: Knex;
let tmpDir: string;
let listUnifiedTasks: typeof import('./UnifiedTaskProjection').listUnifiedTasks;

describe('UnifiedTaskProjection', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    await db('projects').insert({ id: 'project-1', name: 'Projection', create_time: 1, update_time: 1 });
    await db('production_runs').insert({ id: 'run-1', project_id: 'project-1', name: 'Run', source: 'manual', status: 'waiting_approval', create_time: 1, update_time: 6 });
    await db('production_run_tasks').insert({ id: 'production-task-1', run_id: 'run-1', kind: 'asset', title: 'Approve lead asset', status: 'waiting_approval', approval_status: 'pending', sort_order: 0, create_time: 1, update_time: 6 });
    await db('generation_tasks').insert({ id: 'generation-task-1', project_id: 'project-1', type: 'image', provider: 'test', status: 'done', create_time: 2, update_time: 4 });
    await db('pipeline_runs').insert({ id: 'pipeline-1', project_id: 'project-1', status: 'error', steps: '[]', results: '[]', current_index: 0, create_time: 3, update_time: 5 });
    vi.doMock('../db/knex', () => ({ default: db }));
    ({ listUnifiedTasks } = await import('./UnifiedTaskProjection'));
  });

  afterEach(async () => destroyTestDb(db, tmpDir));

  it('normalizes production, generation, and pipeline records without losing their action semantics', async () => {
    await expect(listUnifiedTasks('project-1')).resolves.toEqual([
      expect.objectContaining({ id: 'production:production-task-1', status: 'waiting_approval', actions: ['approve', 'reject'] }),
      expect.objectContaining({ id: 'pipeline:pipeline-1', status: 'failed', actions: ['retry'] }),
      expect.objectContaining({ id: 'generation:generation-task-1', status: 'succeeded', actions: [] }),
    ]);
  });
});
