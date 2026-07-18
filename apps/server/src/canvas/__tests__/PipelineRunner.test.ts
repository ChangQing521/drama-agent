import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../../__tests__/setup';

interface ImageSubmitParams {
  projectId: string;
  storyboardId: string;
  prompt: string;
  aspectRatio?: string;
}

interface VideoSubmitParams {
  projectId: string;
  storyboardId: string;
  prompt: string;
  references: Array<{ url: string; role?: string; type: string; assetId: string }>;
  ratio?: string;
}

let db: Knex;
let tmpDir: string;
let pipelineRunner: typeof import('../PipelineRunner');
let imageSubmit: ReturnType<typeof vi.fn<(params: ImageSubmitParams) => Promise<string>>>;
let videoSubmit: ReturnType<typeof vi.fn<(params: VideoSubmitParams) => Promise<string>>>;

describe('PipelineRunner', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();

    imageSubmit = vi.fn(async () => {
      const taskId = 'image-task-1';
      await db('generation_tasks').insert({
        id: taskId,
        project_id: 'project-1',
        type: 'image',
        provider: 'test',
        status: 'pending',
        create_time: Date.now(),
        update_time: Date.now(),
      });
      setTimeout(async () => {
        await db('generation_tasks').where({ id: taskId }).update({
          status: 'done',
          result_url: 'https://cdn.example.com/first.png',
          update_time: Date.now(),
        });
      }, 20);
      return taskId;
    });

    videoSubmit = vi.fn(async () => {
      const taskId = 'video-task-1';
      await db('generation_tasks').insert({
        id: taskId,
        project_id: 'project-1',
        type: 'video',
        provider: 'test',
        status: 'pending',
        create_time: Date.now(),
        update_time: Date.now(),
      });
      setTimeout(async () => {
        await db('generation_tasks').where({ id: taskId }).update({
          status: 'done',
          result_url: '/storage/project-1/generated/second.mp4',
          result_url_remote: 'https://cdn.example.com/second.mp4',
          last_frame_url: 'https://cdn.example.com/second-tail.png',
          update_time: Date.now(),
        });
      }, 20);
      return taskId;
    });

    vi.doMock('../../db/knex', () => ({ default: db }));
    vi.doMock('../../ai/imageService', () => ({ submitImageGeneration: imageSubmit }));
    vi.doMock('../../ai/videoService', () => ({ submitVideoGeneration: videoSubmit }));
    vi.doMock('../../utils/socket-emit', () => ({ emitEvent: vi.fn() }));
    pipelineRunner = await import('../PipelineRunner');

    await db('projects').insert({
      id: 'project-1',
      name: 'Pipeline test project',
      create_time: Date.now(),
      update_time: Date.now(),
    });
  });

  afterEach(async () => {
    await destroyTestDb(db, tmpDir);
  });

  it('waits for each task and passes the previous result as a multimodal reference', async () => {
    const result = await pipelineRunner.runPipeline('project-1', [
      { storyboardId: 'storyboard-1', type: 'image', prompt: 'first' },
      { storyboardId: 'storyboard-2', type: 'video', prompt: 'second', aspectRatio: '16:9' },
    ]);

    expect(result.status).toBe('pending');
    expect(result.steps).toEqual([]);

    await vi.waitFor(async () => {
      const pipeline = await db('pipeline_runs').where({ id: result.pipelineId }).first();
      expect(pipeline?.status).toBe('done');
    }, { timeout: 12_000 });

    expect(videoSubmit).toHaveBeenCalledWith(expect.objectContaining({
      references: [{
        type: 'scene',
        assetId: 'image-task-1-reference',
        url: 'https://cdn.example.com/first.png',
      }],
    }));

    const pipeline = await db('pipeline_runs').where({ id: result.pipelineId }).first();
    expect(JSON.parse(pipeline?.results as string)).toEqual([
      expect.objectContaining({ taskId: 'image-task-1', resultUrl: 'https://cdn.example.com/first.png' }),
      expect.objectContaining({
        taskId: 'video-task-1',
        resultUrl: '/storage/project-1/generated/second.mp4',
        referenceUrl: 'https://cdn.example.com/second.mp4',
        lastFrameUrl: 'https://cdn.example.com/second-tail.png',
      }),
    ]);
  }, 15_000);

  it('resumes a pipeline with an already persisted current task', async () => {
    const pipelineId = 'pipeline-resume-1';
    await db('generation_tasks').insert({
      id: 'existing-task-1',
      project_id: 'project-1',
      type: 'video',
      provider: 'test',
      status: 'done',
      result_url: 'https://cdn.example.com/existing.mp4',
      last_frame_url: 'https://cdn.example.com/existing-tail.png',
      create_time: Date.now(),
      update_time: Date.now(),
    });
    await db('pipeline_runs').insert({
      id: pipelineId,
      project_id: 'project-1',
      status: 'running',
      steps: JSON.stringify([{ storyboardId: 'storyboard-1', type: 'video', prompt: 'resume' }]),
      results: JSON.stringify([]),
      current_index: 0,
      current_task_id: 'existing-task-1',
      create_time: Date.now(),
      update_time: Date.now(),
    });

    await pipelineRunner.resumePipelines();

    await vi.waitFor(async () => {
      const pipeline = await db('pipeline_runs').where({ id: pipelineId }).first();
      expect(pipeline?.status).toBe('done');
    });

    expect(videoSubmit).not.toHaveBeenCalled();
  });

  it('builds no references for the first step', () => {
    expect(pipelineRunner.buildStepReferences(undefined)).toEqual([]);
  });

  it('uses a previous video result as a video reference', () => {
    expect(pipelineRunner.buildStepReferences({
      storyboardId: 'storyboard-1',
      type: 'video',
      taskId: 'video-task-1',
      resultUrl: 'https://cdn.example.com/video.mp4',
      referenceUrl: 'https://cdn.example.com/video.mp4',
      lastFrameUrl: 'https://cdn.example.com/tail.png',
    })).toEqual([{
      type: 'video',
      assetId: 'video-task-1-reference',
      url: 'https://cdn.example.com/video.mp4',
    }]);
  });

  it('keeps a cancelled pipeline cancelled while its current task is still active', async () => {
    imageSubmit.mockImplementationOnce(async () => {
      await db('generation_tasks').insert({
        id: 'slow-image-task', project_id: 'project-1', type: 'image', provider: 'test', status: 'running',
        create_time: Date.now(), update_time: Date.now(),
      });
      return 'slow-image-task';
    });
    const result = await pipelineRunner.runPipeline('project-1', [
      { storyboardId: 'storyboard-1', type: 'image', prompt: 'wait' },
    ]);

    await vi.waitFor(async () => {
      const pipeline = await db('pipeline_runs').where({ id: result.pipelineId }).first();
      expect(pipeline?.current_task_id).toBe('slow-image-task');
    });
    await pipelineRunner.cancelPipeline(result.pipelineId);
    await new Promise((resolve) => setTimeout(resolve, 25));

    const pipeline = await db('pipeline_runs').where({ id: result.pipelineId }).first();
    expect(pipeline?.status).toBe('cancelled');
  });
});
