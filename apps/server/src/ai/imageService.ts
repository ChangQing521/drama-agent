import { v4 as uuid } from 'uuid';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import db from '../db/knex';
import { emitEvent } from '../utils/socket-emit';
import { executeWithFallback } from './fallback-chain';
import type { ProviderConfig } from './provider-router';

const activeImageTasks = new Set<string>();

export interface ImageGenerationRequest {
  prompt: string;
  aspectRatio: string;
}

export async function submitImageGeneration(params: {
  projectId: string;
  storyboardId: string;
  prompt: string;
  aspectRatio?: string;
}): Promise<string> {
  const taskId = uuid();
  const now = Date.now();

  await db('generation_tasks').insert({
    id: taskId,
    project_id: params.projectId,
    storyboard_id: params.storyboardId,
    type: 'image',
    provider: 'pending',
    status: 'pending',
    request_json: JSON.stringify({
      prompt: params.prompt,
      aspectRatio: params.aspectRatio ?? '16:9',
    } satisfies ImageGenerationRequest),
    create_time: now,
    update_time: now,
  });

  // Async execution — do not block the request
  startImageGeneration(taskId, params.projectId, params.prompt, params.aspectRatio ?? '16:9');

  return taskId;
}

/** Cancel an image task locally. A provider request already in flight cannot
 * be revoked, but its eventual result is deliberately ignored. */
export async function cancelImageTask(taskId: string): Promise<void> {
  const changed = await db('generation_tasks')
    .where({ id: taskId, type: 'image' })
    .whereIn('status', ['pending', 'running'])
    .update({
      status: 'cancelled',
      error_message: 'Cancelled by user',
      completed_time: Date.now(),
      update_time: Date.now(),
    });
  if (changed === 0) throw new Error('Only an active image task can be cancelled');
  emitStatus(taskId, 'cancelled');
}

/** Retry preserves the original task as an audit record and submits a new one. */
export async function retryImageTask(taskId: string): Promise<string> {
  const task = await db('generation_tasks').where({ id: taskId, type: 'image' }).first();
  if (!task) throw new Error('Image task not found');
  if (!['error', 'cancelled'].includes(task.status)) {
    throw new Error('Only a failed or cancelled image task can be retried');
  }
  const request = parseImageGenerationRequest(task.request_json);
  if (!request || !task.storyboard_id) throw new Error('Image task cannot be retried because its original request is incomplete');
  return submitImageGeneration({
    projectId: task.project_id,
    storyboardId: task.storyboard_id,
    prompt: request.prompt,
    aspectRatio: request.aspectRatio,
  });
}

async function executeImageGeneration(
  taskId: string,
  projectId: string,
  prompt: string,
  aspectRatio: string,
): Promise<void> {
  const started = await db('generation_tasks')
    .where({ id: taskId })
    .whereIn('status', ['pending', 'running'])
    .update({ status: 'running', error_message: null, update_time: Date.now() });
  if (started === 0) return;
  emitStatus(taskId, 'running');

  try {
    const url = await executeWithFallback<string>(
      'image',
      async (provider: ProviderConfig) => {
        return await generateImageByProvider(provider, prompt, aspectRatio, taskId, projectId);
      },
      { maxRetries: 3, timeout: 180_000 },
    );

    const completed = await db('generation_tasks')
      .where({ id: taskId })
      .whereIn('status', ['pending', 'running'])
      .update({ status: 'done', result_url: url, completed_time: Date.now(), update_time: Date.now() });
    if (completed === 0) return;

    // Update the storyboard's image_url
    const task = await db('generation_tasks').where({ id: taskId }).first();
    if (task?.storyboard_id) {
      await db('storyboards')
        .where({ id: task.storyboard_id })
        .update({ image_url: url, update_time: Date.now() });
    }

    emitStatus(taskId, 'done');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const failed = await db('generation_tasks')
      .where({ id: taskId })
      .whereIn('status', ['pending', 'running'])
      .update({ status: 'error', error_message: message, completed_time: Date.now(), update_time: Date.now() });
    if (failed === 0) return;
    emitStatus(taskId, 'error');
  }
}

function startImageGeneration(taskId: string, projectId: string, prompt: string, aspectRatio: string): void {
  if (activeImageTasks.has(taskId)) return;
  activeImageTasks.add(taskId);
  void executeImageGeneration(taskId, projectId, prompt, aspectRatio)
    .catch((err) => console.error(`[ImageService] Unhandled error for task ${taskId}:`, err))
    .finally(() => activeImageTasks.delete(taskId));
}

/**
 * Resume image tasks that were interrupted by a process restart.
 *
 * Image APIs are synchronous from our perspective and generally do not expose
 * a remote task ID, so an interrupted request is retried from its persisted
 * input. This can produce a duplicate remote generation if the process died
 * after the provider completed but before our database was updated.
 */
export async function resumeImageTasks(): Promise<void> {
  const tasks = await db('generation_tasks')
    .where({ type: 'image' })
    .whereIn('status', ['pending', 'running']);

  for (const task of tasks) {
    const request = parseImageGenerationRequest(task.request_json);
    if (!request) {
      const errorMessage = 'Image task cannot be resumed because request_json is missing or invalid';
      await db('generation_tasks').where({ id: task.id }).update({
        status: 'error',
        error_message: errorMessage,
        update_time: Date.now(),
      });
      emitStatus(task.id, 'error');
      console.error(`[ImageService] ${errorMessage}: ${task.id}`);
      continue;
    }

    startImageGeneration(task.id, task.project_id, request.prompt, request.aspectRatio);
  }
}

export function parseImageGenerationRequest(value: unknown): ImageGenerationRequest | null {
  if (typeof value !== 'string') return null;

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (typeof parsed.prompt !== 'string' || parsed.prompt.length === 0) return null;
    if (typeof parsed.aspectRatio !== 'string' || parsed.aspectRatio.length === 0) return null;
    return { prompt: parsed.prompt, aspectRatio: parsed.aspectRatio };
  } catch {
    return null;
  }
}

async function generateImageByProvider(
  provider: ProviderConfig,
  prompt: string,
  aspectRatio: string,
  taskId: string,
  projectId: string,
): Promise<string> {
  const baseUrl = provider.baseUrl || 'https://api.openai.com/v1';
  const model = provider.model || 'dall-e-3';

  const response = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({
      model,
      prompt,
      n: 1,
      size: aspectRatioToSize(aspectRatio),
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Image API error ${response.status}: ${body}`);
  }

  const data = (await response.json()) as {
    data?: Array<{ url?: string; b64_json?: string }>;
  };
  const result = data.data?.[0];
  if (result?.url) return result.url;
  if (result?.b64_json) return persistBase64Image(result.b64_json, taskId, projectId);
  throw new Error('Image API returned neither url nor b64_json');
}

async function persistBase64Image(encoded: string, id: string, projectId: string): Promise<string> {
  const base64 = encoded.replace(/^data:image\/[^;]+;base64,/, '');
  const directory = path.join(process.cwd(), 'data', 'projects', projectId, 'generated');
  await mkdir(directory, { recursive: true });
  const filename = `${id}.png`;
  await writeFile(path.join(directory, filename), Buffer.from(base64, 'base64'));
  return `/storage/${projectId}/generated/${filename}`;
}

function aspectRatioToSize(ar: string): string {
  if (ar === '9:16') return '1024x1792';
  if (ar === '1:1') return '1024x1024';
  return '1792x1024';
}

function emitStatus(taskId: string, status: string): void {
  emitEvent('generation:status', { taskId, status });
}
