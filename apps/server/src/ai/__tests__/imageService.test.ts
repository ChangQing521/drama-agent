import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../../__tests__/setup';

let imageService: typeof import('../imageService');
const fallback = vi.hoisted(() => ({ executeWithFallback: vi.fn() }));

describe('Image generation task persistence', () => {
  let db: Knex;
  let tmpDir: string;

  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    vi.doMock('../../db/knex', () => ({ default: db }));
    fallback.executeWithFallback.mockReset();
    fallback.executeWithFallback.mockResolvedValue('https://cdn.example.com/generated.png');
    vi.doMock('../fallback-chain', () => fallback);

    imageService = await import('../imageService');

    await db('projects').insert({
      id: 'project-1',
      name: 'Image test project',
      create_time: Date.now(),
      update_time: Date.now(),
    });
    await db('scripts').insert({
      id: 'script-1',
      project_id: 'project-1',
      episode_number: 1,
      content: 'Test script',
    });
    await db('storyboards').insert({
      id: 'storyboard-1',
      script_id: 'script-1',
      episode_number: 1,
      scene_number: 1,
      create_time: Date.now(),
      update_time: Date.now(),
    });
  });

  afterEach(async () => {
    await destroyTestDb(db, tmpDir);
  });

  it('serializes image requests so a task can be resumed', async () => {
    const taskId = await imageService.submitImageGeneration({
      projectId: 'project-1',
      storyboardId: 'storyboard-1',
      prompt: 'A rainy city street',
      aspectRatio: '9:16',
    });

    const task = await db('generation_tasks').where({ id: taskId }).first();
    expect(task?.request_json).toBe(JSON.stringify({
      prompt: 'A rainy city street',
      aspectRatio: '9:16',
    }));
  });

  it('resumes pending image tasks from persisted input', async () => {
    const taskId = 'image-task-1';
    await db('generation_tasks').insert({
      id: taskId,
      project_id: 'project-1',
      type: 'image',
      provider: 'pending',
      status: 'running',
      request_json: JSON.stringify({ prompt: 'A mountain at dawn', aspectRatio: '16:9' }),
      create_time: Date.now(),
      update_time: Date.now(),
    });

    await imageService.resumeImageTasks();

    await vi.waitFor(async () => {
      const task = await db('generation_tasks').where({ id: taskId }).first();
      expect(task?.status).toBe('done');
      expect(task?.result_url).toBe('https://cdn.example.com/generated.png');
    });
  });

  it('does not start the same recovered image task twice in one process', async () => {
    await db('generation_tasks').insert({
      id: 'image-task-once', project_id: 'project-1', type: 'image', provider: 'pending', status: 'pending',
      request_json: JSON.stringify({ prompt: 'One call', aspectRatio: '16:9' }), create_time: Date.now(), update_time: Date.now(),
    });
    await Promise.all([imageService.resumeImageTasks(), imageService.resumeImageTasks()]);
    await vi.waitFor(() => expect(fallback.executeWithFallback).toHaveBeenCalledTimes(1));
  });

  it('rejects invalid persisted image requests instead of leaving them active', async () => {
    const taskId = 'image-task-invalid';
    await db('generation_tasks').insert({
      id: taskId,
      project_id: 'project-1',
      type: 'image',
      provider: 'pending',
      status: 'pending',
      request_json: '{not-json}',
      create_time: Date.now(),
      update_time: Date.now(),
    });

    await imageService.resumeImageTasks();

    const task = await db('generation_tasks').where({ id: taskId }).first();
    expect(task?.status).toBe('error');
    expect(task?.error_message).toContain('request_json');
  });

  it('parses valid persisted input', () => {
    expect(imageService.parseImageGenerationRequest('{"prompt":"p","aspectRatio":"1:1"}'))
      .toEqual({ prompt: 'p', aspectRatio: '1:1' });
  });

  it('returns null for malformed input', () => {
    expect(imageService.parseImageGenerationRequest('{"prompt":""}')).toBeNull();
    expect(imageService.parseImageGenerationRequest(null)).toBeNull();
  });

  it('creates a new task when retrying a failed image generation', async () => {
    await db('generation_tasks').insert({
      id: 'failed-image-task', project_id: 'project-1', storyboard_id: 'storyboard-1',
      type: 'image', provider: 'test', status: 'error',
      request_json: JSON.stringify({ prompt: 'Retry me', aspectRatio: '1:1' }),
      create_time: Date.now(), update_time: Date.now(),
    });

    const replacementId = await imageService.retryImageTask('failed-image-task');
    expect(replacementId).not.toBe('failed-image-task');
    const replacement = await db('generation_tasks').where({ id: replacementId }).first();
    expect(replacement).toMatchObject({ storyboard_id: 'storyboard-1' });
    expect(replacement?.request_json).toBe(JSON.stringify({ prompt: 'Retry me', aspectRatio: '1:1' }));
  });

  it('does not let an in-flight provider response overwrite a cancellation', async () => {
    let resolveProvider: ((url: string) => void) | undefined;
    fallback.executeWithFallback.mockImplementationOnce(() => new Promise<string>((resolve) => { resolveProvider = resolve; }));
    const taskId = await imageService.submitImageGeneration({
      projectId: 'project-1', storyboardId: 'storyboard-1', prompt: 'Cancel me', aspectRatio: '16:9',
    });
    await vi.waitFor(async () => {
      const task = await db('generation_tasks').where({ id: taskId }).first();
      expect(task?.status).toBe('running');
    });
    await imageService.cancelImageTask(taskId);
    resolveProvider?.('https://cdn.example.com/ignored.png');
    await new Promise((resolve) => setTimeout(resolve, 10));

    const task = await db('generation_tasks').where({ id: taskId }).first();
    expect(task?.status).toBe('cancelled');
  });
});
