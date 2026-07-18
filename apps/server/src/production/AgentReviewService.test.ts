import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../__tests__/setup';

let db: Knex;
let tmpDir: string;
let createAgentReviewRun: typeof import('./AgentReviewService').createAgentReviewRun;

describe('Agent review audit', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    await db('projects').insert({ id: 'project-1', name: 'Audit', create_time: 1, update_time: 1 });
    vi.doMock('../db/knex', () => ({ default: db }));
    ({ createAgentReviewRun } = await import('./AgentReviewService'));
  });

  afterEach(async () => destroyTestDb(db, tmpDir));

  it('stores full Agent output and supervision with a waiting approval task', async () => {
    const supervision = {
      verdict: 'manual_review' as const,
      score: 65,
      checks: {
        format: { passed: true, notes: 'ok' }, consistency: { passed: false, notes: 'conflict' },
        quality: { passed: true, notes: 'ok' }, executability: { passed: true, notes: 'ok' },
      },
      issues: [{ severity: 'warning' as const, location: 'scene 2', description: 'conflict', suggestion: 'review' }],
      summary: 'Requires a human decision',
    };
    const created = await createAgentReviewRun({
      projectId: 'project-1', sessionId: 'session-1',
      task: { id: 'agent-task-1', type: 'script', description: 'Draft a scene', params: {} },
      output: 'The complete output must be kept, not only a preview.',
      supervision,
      supervisionRounds: 2,
    });

    const run = await db('production_runs').where({ id: created.runId }).first();
    const task = await db('production_run_tasks').where({ id: created.taskId }).first();
    expect(run?.status).toBe('waiting_approval');
    expect(task).toMatchObject({ status: 'waiting_approval', approval_status: 'pending', kind: 'manual' });
    expect(JSON.parse(task?.output as string)).toEqual({
      output: 'The complete output must be kept, not only a preview.',
      supervision,
    });
    expect(JSON.parse(task?.input as string)).toMatchObject({
      provenance: { agentSessionId: 'session-1', agentTaskId: 'agent-task-1', supervisionRounds: 2 },
    });
  });
});
