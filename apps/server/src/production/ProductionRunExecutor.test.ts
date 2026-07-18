import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../__tests__/setup';

let db: Knex;
let tmpDir: string;
let service: typeof import('./ProductionRunService');
let Executor: typeof import('./ProductionRunExecutor').ProductionRunExecutor;

describe('ProductionRunExecutor', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    await db('projects').insert({ id: 'project-1', name: 'Executor', create_time: 1, update_time: 1 });
    vi.doMock('../db/knex', () => ({ default: db }));
    vi.doMock('../utils/socket-emit', () => ({ emitEvent: vi.fn() }));
    service = await import('./ProductionRunService');
    ({ ProductionRunExecutor: Executor } = await import('./ProductionRunExecutor'));
  });

  afterEach(async () => destroyTestDb(db, tmpDir));

  it('executes only dependency-ready steps and pauses at an approval gate with persisted output', async () => {
    const dispatched: string[] = [];
    const executor = new Executor(async (task) => {
      dispatched.push(task.id);
      return { type: 'completed', output: { completedTask: task.id } };
    });
    const { id } = await service.createProductionRun({
      projectId: 'project-1',
      name: 'Dependency run',
      tasks: [
        { id: 'first', kind: 'manual', title: 'First' },
        { id: 'second', parentTaskId: 'first', kind: 'manual', title: 'Review second', requiresApproval: true },
      ],
    });

    executor.start(id);

    await vi.waitFor(async () => {
      const second = await db('production_run_tasks').where({ id: 'second' }).first();
      expect(second).toMatchObject({ status: 'waiting_approval' });
    }, { timeout: 4_000 });

    expect(dispatched).toEqual(['first', 'second']);
    expect(await db('production_run_tasks').where({ id: 'second' }).first()).toMatchObject({ output: JSON.stringify({ completedTask: 'second' }) });
    expect(await db('production_runs').where({ id }).first()).toMatchObject({ status: 'waiting_approval' });

    await service.reviewProductionTask(id, 'second', 'approved');
    expect(await db('production_runs').where({ id }).first()).toMatchObject({ status: 'completed' });
  });

  it('does not re-dispatch a task that already references an active external generation', async () => {
    const dispatch = vi.fn(async () => ({ type: 'completed' as const, output: {} }));
    const executor = new Executor(dispatch);
    const { id } = await service.createProductionRun({ projectId: 'project-1', name: 'External run', tasks: [{ id: 'image-step', kind: 'image', title: 'Image' }] });
    await db('generation_tasks').insert({ id: 'generation-1', project_id: 'project-1', type: 'image', provider: 'test', status: 'running', create_time: 1, update_time: 1 });
    await db('production_runs').where({ id }).update({ status: 'running' });
    await db('production_run_tasks').where({ id: 'image-step' }).update({ status: 'running', generation_task_id: 'generation-1' });

    await service.recoverProductionRuns();
    executor.start(id);
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(dispatch).not.toHaveBeenCalled();
    expect(await db('production_run_tasks').where({ id: 'image-step' }).first()).toMatchObject({ status: 'running' });
  });
});
