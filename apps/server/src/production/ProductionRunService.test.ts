import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../__tests__/setup';

let db: Knex;
let tmpDir: string;
let service: typeof import('./ProductionRunService');

describe('ProductionRunService', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    await db('projects').insert({
      id: 'project-1', name: 'Production test', create_time: Date.now(), update_time: Date.now(),
    });
    vi.doMock('../db/knex', () => ({ default: db }));
    vi.doMock('../utils/socket-emit', () => ({ emitEvent: vi.fn() }));
    service = await import('./ProductionRunService');
  });

  afterEach(async () => {
    await destroyTestDb(db, tmpDir);
  });

  it('records an auditable approval workflow and completes the run', async () => {
    const { id } = await service.createProductionRun({
      projectId: 'project-1',
      name: 'Episode 1 assets',
      tasks: [{ kind: 'asset', title: 'Review hero asset', requiresApproval: true }],
    });
    const task = await db('production_run_tasks').where({ run_id: id }).first();

    await service.transitionProductionRun(id, 'queued');
    await service.transitionProductionRun(id, 'running');
    await service.transitionProductionTask(id, task.id, 'queued');
    await service.transitionProductionTask(id, task.id, 'running');
    await service.transitionProductionTask(id, task.id, 'waiting_approval');
    await service.reviewProductionTask(id, task.id, 'approved', 'Visual continuity verified');

    const run = await service.getProductionRun(id);
    expect(run).toMatchObject({ status: 'completed' });
    expect(run?.tasks).toEqual([expect.objectContaining({ status: 'succeeded', approval_status: 'approved' })]);
    expect(run?.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'task.reviewed' }),
      expect.objectContaining({ type: 'run.status-changed' }),
    ]));
  });

  it('returns interrupted work to an explicit resumable queue on restart', async () => {
    const { id } = await service.createProductionRun({
      projectId: 'project-1', name: 'Interrupted run', tasks: [{ kind: 'image', title: 'Generate frame' }],
    });
    const task = await db('production_run_tasks').where({ run_id: id }).first();
    await db('production_runs').where({ id }).update({ status: 'running' });
    await db('production_run_tasks').where({ id: task.id }).update({ status: 'running' });

    await expect(service.recoverProductionRuns()).resolves.toContain(id);

    expect(await db('production_runs').where({ id }).first()).toMatchObject({ status: 'queued' });
    expect(await db('production_run_tasks').where({ id: task.id }).first()).toMatchObject({ status: 'queued' });
  });

  it('places an Agent-created manual review directly in the approval queue', async () => {
    const { id } = await service.createProductionRun({
      projectId: 'project-1',
      name: 'Agent review',
      source: 'agent',
      tasks: [{ kind: 'manual', title: 'Review Agent output', requiresApproval: true }],
    });
    expect(await db('production_runs').where({ id }).first()).toMatchObject({ status: 'waiting_approval' });
    expect(await db('production_run_tasks').where({ run_id: id }).first()).toMatchObject({ status: 'waiting_approval', approval_status: 'pending' });
  });
});
