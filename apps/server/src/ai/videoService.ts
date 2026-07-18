import { v4 as uuid } from 'uuid';
import fs from 'fs';
import path from 'path';
import db from '../db/knex';
import { emitEvent } from '../utils/socket-emit';
import { getDefaultProvider } from './provider-router';
import { TosClient } from '@volcengine/tos-sdk';
import { loadAppConfig } from '../config/AppConfig';

// ─── Constants ───────────────────────────────────────────────────────

/** Task timeout: 48 hours in seconds (API uses seconds, not ms) */
const TASK_TIMEOUT_SEC = 172_800;

/** Seedance 2.0 duration range */
const DURATION_MIN = 4;
const DURATION_MAX = 15;

/** Max reference counts per Seedance 2.0 spec */
const MAX_REF_IMAGES = 9;
const MAX_REF_VIDEOS = 3;
const MAX_REF_AUDIO = 3;

/** Model aliases → actual model IDs */
const MODEL_ALIASES: Record<string, string> = {
  'seedance-2.0': 'doubao-seedance-2-0-260128',
  'seedance-2.0-pro': 'doubao-seedance-2-0-260128',
  'seedance-2.0-fast': 'doubao-seedance-2-0-fast-260128',
  'doubao-seedance-2.0-pro': 'doubao-seedance-2-0-260128',
  'doubao-seedance-2-0-pro': 'doubao-seedance-2-0-260128',
  'doubao-seedance-2.0-fast': 'doubao-seedance-2-0-fast-260128',
  'doubao-seedance-2-0-fast': 'doubao-seedance-2-0-fast-260128',
};

/** Valid resolution values */
const VALID_RESOLUTIONS = ['480p', '720p', '1080p', '4k'] as const;

/** Valid ratio values */
const VALID_RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'] as const;

// ─── Types ───────────────────────────────────────────────────────────

export interface VideoReference {
  type: 'scene' | 'character' | 'prop' | 'video' | 'audio';
  assetId: string;
  /** Public URL (http/https) or local file path or data URI (data:image/...;base64,...) */
  url: string;
  role?: 'reference_image' | 'first_frame' | 'last_frame';
}

// ─── Base64 Utilities ────────────────────────────────────────────────

/** MIME type mapping for common file extensions */
const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp',
  '.bmp': 'image/bmp', '.gif': 'image/gif',
  '.tiff': 'image/tiff', '.heic': 'image/heic', '.heif': 'image/heif',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime',
};

/**
 * Convert a local file path to a base64 data URI.
 * Returns the original string if it's already a URL or data URI.
 */
function toDataUri(filePath: string): string {
  // Already a URL or data URI
  if (filePath.startsWith('http://') || filePath.startsWith('https://') || filePath.startsWith('data:')) {
    return filePath;
  }

  // Local file path → read and convert
  const absPath = filePath.startsWith('/storage/')
    ? path.join(process.cwd(), 'data', 'projects', filePath.slice('/storage/'.length))
    : path.isAbsolute(filePath)
      ? filePath
      : path.join(process.cwd(), filePath);

  if (!fs.existsSync(absPath)) {
    throw new Error(`File not found: ${absPath}`);
  }

  const buffer = fs.readFileSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_MAP[ext] || 'application/octet-stream';

  return `data:${mime};base64,${buffer.toString('base64')}`;
}

/**
 * Resolve a reference URL: local path → base64 data URI, or keep URL as-is.
 * Images and audio use base64, videos must use URL.
 */
function resolveReferenceUrl(ref: VideoReference): string {
  if (ref.type === 'video') {
    if (!ref.url.startsWith('https://') && !ref.url.startsWith('http://') && !ref.url.startsWith('asset://')) {
      throw new Error('Seedance reference videos require a public URL or asset:// ID');
    }
    return ref.url;
  }
  return toDataUri(ref.url);
}

interface ContentText {
  type: 'text';
  text: string;
}

interface ContentImage {
  type: 'image_url';
  image_url: { url: string };
  role: 'reference_image' | 'first_frame' | 'last_frame';
}

interface ContentVideo {
  type: 'video_url';
  video_url: { url: string };
  role: 'reference_video';
}

interface ContentAudio {
  type: 'audio_url';
  audio_url: { url: string };
  role: 'reference_audio';
}

type ContentItem = ContentText | ContentImage | ContentVideo | ContentAudio;

interface SeedanceCreateRequest {
  model: string;
  content: ContentItem[];
  callback_url?: string;
  return_last_frame?: boolean;
  execution_expires_after?: number;
  generate_audio?: boolean;
  resolution?: string;
  ratio?: string;
  duration?: number;
  watermark?: boolean;
  priority?: number;
}

export interface SeedanceTaskResponse {
  id: string;
  model: string;
  status: 'queued' | 'running' | 'cancelled' | 'succeeded' | 'failed' | 'expired';
  error: { code: string; message: string } | null;
  created_at: number;
  updated_at: number;
  content?: {
    video_url?: string;
    last_frame_url?: string;
  };
  resolution: string;
  ratio: string;
  duration: number;
  framespersecond: number;
  generate_audio: boolean;
  usage?: {
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface SeedanceTaskListResponse {
  total: number;
  items: SeedanceTaskResponse[];
}

interface VideoTaskRow {
  id: string;
  project_id: string;
  storyboard_id: string | null;
  external_task_id: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────

function resolveModel(model?: string): string {
  const input = model || 'seedance-2.0';
  return MODEL_ALIASES[input] || input;
}

function normalizeDuration(d?: number): number {
  if (d === -1) return -1; // auto-select
  return Math.min(DURATION_MAX, Math.max(DURATION_MIN, Math.round(d || 10)));
}

function normalizeResolution(r?: string): string {
  if (r && VALID_RESOLUTIONS.includes(r as typeof VALID_RESOLUTIONS[number])) return r;
  return '720p';
}

function normalizeRatio(r?: string): string {
  if (r && VALID_RATIOS.includes(r as typeof VALID_RATIOS[number])) return r;
  return 'adaptive';
}

// ─── Content Builder ─────────────────────────────────────────────────

/**
 * Build the content array for Seedance 2.0 multimodal reference mode.
 *
 * Order: text prompt → scene images → character images → prop images → videos → audio
 * Respects max reference limits per API spec.
 */
export function buildSeedanceContent(
  prompt: string,
  references: VideoReference[],
): ContentItem[] {
  const content: ContentItem[] = [];

  // Text prompt (always first if present)
  if (prompt) {
    content.push({ type: 'text', text: prompt });
  }

  // Sort references by type priority
  const sortOrder: Record<string, number> = {
    scene: 0,
    character: 1,
    prop: 2,
    video: 3,
    audio: 4,
  };
  const sorted = [...references].sort(
    (a, b) => (sortOrder[a.type] ?? 99) - (sortOrder[b.type] ?? 99),
  );

  // Separate by type for limit enforcement
  const images = sorted.filter((r) => ['scene', 'character', 'prop'].includes(r.type));
  const videos = sorted.filter((r) => r.type === 'video');
  const audios = sorted.filter((r) => r.type === 'audio');
  if (images.length > MAX_REF_IMAGES) throw new Error(`Seedance supports at most ${MAX_REF_IMAGES} images`);
  if (videos.length > MAX_REF_VIDEOS) throw new Error(`Seedance supports at most ${MAX_REF_VIDEOS} videos`);
  if (audios.length > MAX_REF_AUDIO) throw new Error(`Seedance supports at most ${MAX_REF_AUDIO} audio files`);
  if (audios.length > 0 && images.length === 0 && videos.length === 0) {
    throw new Error('Seedance audio references require at least one image or video');
  }

  const frameImages = images.filter((ref) => ref.role === 'first_frame' || ref.role === 'last_frame');
  const referenceImages = images.filter((ref) => !ref.role || ref.role === 'reference_image');
  if (frameImages.length > 0 && (referenceImages.length > 0 || videos.length > 0 || audios.length > 0)) {
    throw new Error('First/last-frame mode cannot be mixed with multimodal references');
  }
  if (images.some((ref) => ref.role === 'last_frame') && !images.some((ref) => ref.role === 'first_frame')) {
    throw new Error('A last frame requires a first frame');
  }

  for (const ref of images) {
    const url = resolveReferenceUrl(ref);
    content.push({
      type: 'image_url',
      image_url: { url },
      role: ref.role || 'reference_image',
    });
  }

  for (const ref of videos) {
    content.push({
      type: 'video_url',
      video_url: { url: resolveReferenceUrl(ref) },
      role: 'reference_video',
    });
  }

  // Add audio (max 3) — resolve local paths to base64 data URIs
  for (const ref of audios) {
    const url = resolveReferenceUrl(ref);
    content.push({
      type: 'audio_url',
      audio_url: { url },
      role: 'reference_audio',
    });
  }

  return content;
}

// ─── API Client ──────────────────────────────────────────────────────

const BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

function getAuthHeaders(apiKey: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
}

/**
 * POST /contents/generations/tasks — Create a video generation task.
 * Returns the external task ID.
 */
async function createTask(
  apiKey: string,
  request: SeedanceCreateRequest,
): Promise<string> {
  const url = `${BASE_URL}/contents/generations/tasks`;

  const response = await fetch(url, {
    method: 'POST',
    headers: getAuthHeaders(apiKey),
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Seedance create task failed (${response.status}): ${text}`);
  }

  const data = (await response.json()) as { id: string };
  if (!data.id) {
    throw new Error(`Seedance create task returned no ID: ${JSON.stringify(data)}`);
  }

  return data.id;
}

/**
 * GET /contents/generations/tasks/{id} — Query task status.
 */
export async function querySeedanceTask(
  apiKey: string,
  taskId: string,
): Promise<SeedanceTaskResponse> {
  const url = `${BASE_URL}/contents/generations/tasks/${taskId}`;

  const response = await fetch(url, {
    headers: getAuthHeaders(apiKey),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Seedance query task failed (${response.status}): ${text}`);
  }

  return (await response.json()) as SeedanceTaskResponse;
}

export async function listSeedanceTasks(params: {
  pageNum?: number;
  pageSize?: number;
  status?: string;
  taskIds?: string[];
  model?: string;
} = {}): Promise<SeedanceTaskListResponse> {
  const provider = await getDefaultProvider('video');
  if (!provider) throw new Error('No video provider configured');

  const search = new URLSearchParams({
    page_num: String(params.pageNum || 1),
    page_size: String(params.pageSize || 20),
  });
  if (params.status) search.set('filter.status', params.status);
  if (params.model) search.set('filter.model', params.model);
  for (const id of params.taskIds || []) search.append('filter.task_ids', id);

  const response = await fetch(`${BASE_URL}/contents/generations/tasks?${search}`, {
    headers: getAuthHeaders(provider.apiKey),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Seedance list tasks failed (${response.status}): ${text}`);
  }
  return (await response.json()) as SeedanceTaskListResponse;
}

/**
 * DELETE /contents/generations/tasks/{id} — Cancel or delete a task.
 * - queued → cancelled
 * - succeeded/failed/expired → deleted
 * - running/cancelled → no-op
 */
async function cancelOrDeleteSeedanceTask(
  apiKey: string,
  taskId: string,
): Promise<boolean> {
  const url = `${BASE_URL}/contents/generations/tasks/${taskId}`;

  const response = await fetch(url, {
    method: 'DELETE',
    headers: getAuthHeaders(apiKey),
  });

  return response.ok;
}

// ─── Polling ─────────────────────────────────────────────────────────

/**
 * Poll a Seedance task until it completes, fails, or times out.
 * Returns the video_url on success.
 */
async function pollUntilDone(
  apiKey: string,
  externalTaskId: string,
  localTaskId: string,
  emitFn: (taskId: string, status: string, extra?: Record<string, unknown>) => void,
): Promise<{ videoUrl: string; lastFrameUrl?: string }> {
  const maxAttempts = Math.ceil(TASK_TIMEOUT_SEC / 15); // poll every 15s
  const startTime = Date.now();

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // Check overall timeout
    if (Date.now() - startTime > TASK_TIMEOUT_SEC * 1000) {
      throw new Error(`Seedance task timed out after ${TASK_TIMEOUT_SEC}s`);
    }

    await new Promise((r) => setTimeout(r, 15_000));

    const task = await querySeedanceTask(apiKey, externalTaskId);

    await db('generation_tasks')
      .where({ id: localTaskId })
      .update({
        status: task.status === 'queued' ? 'queued' : 'running',
        remote_status: task.status,
        response_json: JSON.stringify(task),
        update_time: Date.now(),
      });

    // Emit progress
    emitFn(localTaskId, task.status, {
      attempt,
      elapsed: Math.round((Date.now() - startTime) / 1000),
    });

    switch (task.status) {
      case 'succeeded': {
        const videoUrl = task.content?.video_url;
        if (!videoUrl) {
          throw new Error('Seedance task succeeded but no video_url in response');
        }
        const lastFrameUrl = task.content?.last_frame_url;
        return { videoUrl, lastFrameUrl };
      }

      case 'failed': {
        const errMsg = task.error?.message || 'Unknown error';
        const errCode = task.error?.code || 'UNKNOWN';
        throw new Error(`Seedance task failed [${errCode}]: ${errMsg}`);
      }

      case 'expired':
        throw new Error('Seedance task expired (exceeded execution_expires_after)');

      case 'cancelled':
        throw new Error('Seedance task was cancelled');

      case 'queued':
      case 'running':
        // Continue polling
        break;
    }
  }

  throw new Error(`Seedance task polling exceeded max attempts (${maxAttempts})`);
}

// ─── Single Video Generation ─────────────────────────────────────────

export interface SubmitVideoParams {
  projectId: string;
  storyboardId: string;
  prompt: string;
  references: VideoReference[];
  ratio?: string;
  duration?: number;
  resolution?: string;
  model?: string;
  generateAudio?: boolean;
  returnLastFrame?: boolean;
}

/**
 * Submit a single video generation task (Seedance 2.0 multimodal reference mode).
 * Creates a DB record, submits to Seedance API, and starts async polling.
 * Returns the internal task ID immediately.
 */
export async function submitVideoGeneration(params: SubmitVideoParams): Promise<string> {
  const taskId = uuid();
  const now = Date.now();

  // Persist task
  await db('generation_tasks').insert({
    id: taskId,
    project_id: params.projectId,
    storyboard_id: params.storyboardId,
    type: 'video',
    provider: 'seedance',
    status: 'pending',
    request_json: JSON.stringify(params),
    create_time: now,
    update_time: now,
  });

  // Async execution
  executeVideoGeneration(taskId, params).catch((err) => {
    console.error(`[VideoService] Task ${taskId} failed:`, err);
  });

  return taskId;
}

async function executeVideoGeneration(
  taskId: string,
  params: SubmitVideoParams,
): Promise<void> {
  // Mark running
  await db('generation_tasks')
    .where({ id: taskId })
    .update({ status: 'running', update_time: Date.now() });
  emitStatus(taskId, 'running');

  try {
    // Get provider config
    const provider = await getDefaultProvider('video');
    if (!provider) throw new Error('No video provider configured');

    const apiKey = provider.apiKey;
    const model = resolveModel(params.model || (provider.config.model as string));

    // Build request
    const content = buildSeedanceContent(params.prompt, params.references);

    const request: SeedanceCreateRequest = {
      model,
      content,
      ratio: normalizeRatio(params.ratio),
      duration: normalizeDuration(params.duration),
      resolution: normalizeResolution(params.resolution),
      watermark: false,
      generate_audio: params.generateAudio !== false, // default true
      return_last_frame: params.returnLastFrame || false,
      execution_expires_after: TASK_TIMEOUT_SEC,
    };

    // Submit to Seedance API
    const externalTaskId = await createTask(apiKey, request);

    // Update DB with external ID
    await db('generation_tasks')
      .where({ id: taskId })
      .update({
        external_task_id: externalTaskId,
        provider: 'seedance',
        provider_id: provider.id,
        model,
        status: 'queued',
        remote_status: 'queued',
        // Keep the original local request so retries remain possible even
        // after this task has been translated into the provider payload.
        request_json: JSON.stringify(params),
        update_time: Date.now(),
      });
    emitStatus(taskId, 'submitted', { externalTaskId });

    // Poll until done
    const { videoUrl, lastFrameUrl } = await pollUntilDone(
      apiKey,
      externalTaskId,
      taskId,
      emitStatus,
    );

    const stableVideoUrl = await persistRemoteVideo(videoUrl, params.projectId, taskId);
    await db('generation_tasks')
      .where({ id: taskId })
      .update({
        status: 'done',
        remote_status: 'succeeded',
        result_url: stableVideoUrl,
        result_url_remote: videoUrl,
        last_frame_url: lastFrameUrl || null,
        completed_time: Date.now(),
        update_time: Date.now(),
      });

    // Update storyboard
    const task = await db('generation_tasks').where({ id: taskId }).first();
    if (task?.storyboard_id) {
      await db('storyboards')
        .where({ id: task.storyboard_id })
        .update({
          video_url: stableVideoUrl,
          last_frame_url: lastFrameUrl || null,
          status: 'done',
          update_time: Date.now(),
        });
    }

    emitStatus(taskId, 'done', { videoUrl: stableVideoUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db('generation_tasks')
      .where({ id: taskId })
      .update({
        status: 'error',
        remote_status: inferRemoteStatus(message),
        error_message: message,
        completed_time: Date.now(),
        update_time: Date.now(),
      });
    emitStatus(taskId, 'error', { error: message });
  }
}

function emitStatus(
  taskId: string,
  status: string,
  extra?: Record<string, unknown>,
): void {
  emitEvent('generation:status', { taskId, status, ...extra });
}

// ─── Batch Video Generation ──────────────────────────────────────────

export interface BatchVideoStep {
  storyboardId: string;
  prompt: string;
  references: VideoReference[];
  ratio?: string;
  duration?: number;
  resolution?: string;
  model?: string;
  generateAudio?: boolean;
  returnLastFrame?: boolean;
}

export interface BatchVideoResult {
  pipelineId: string;
  tasks: Array<{ storyboardId: string; taskId: string }>;
}

/**
 * Submit batch video generation for multiple storyboards.
 * Each storyboard becomes an independent Seedance task.
 */
export async function submitBatchVideoGeneration(
  projectId: string,
  steps: BatchVideoStep[],
): Promise<BatchVideoResult> {
  const pipelineId = uuid();
  const tasks: Array<{ storyboardId: string; taskId: string }> = [];

  for (const step of steps) {
    const taskId = await submitVideoGeneration({
      projectId,
      storyboardId: step.storyboardId,
      prompt: step.prompt,
      references: step.references,
      ratio: step.ratio,
      duration: step.duration,
      resolution: step.resolution,
      model: step.model,
      generateAudio: step.generateAudio,
      returnLastFrame: step.returnLastFrame,
    });
    tasks.push({ storyboardId: step.storyboardId, taskId });
  }

  emitEvent('pipeline:batch-video', { pipelineId, taskCount: tasks.length });
  return { pipelineId, tasks };
}

// ─── Task Management ─────────────────────────────────────────────────

/**
 * Query the status of a single generation task (local DB + remote Seedance).
 */
export async function getTaskStatus(taskId: string): Promise<Record<string, unknown>> {
  const task = await db('generation_tasks').where({ id: taskId }).first();
  if (!task) throw new Error('Task not found');

  // If still running and has external ID, also query Seedance
  if (task.status === 'running' && task.external_task_id) {
    try {
      const provider = await getDefaultProvider('video');
      if (provider) {
        const remote = await querySeedanceTask(provider.apiKey, task.external_task_id);
        await db('generation_tasks').where({ id: taskId }).update({
          remote_status: remote.status,
          response_json: JSON.stringify(remote),
          update_time: Date.now(),
        });
        return { ...task, remote_status: remote.status, remote_error: remote.error };
      }
    } catch {
      // Ignore remote query failures
    }
  }

  return task;
}

export async function reconcileVideoTasks(): Promise<{ checked: number; updated: number }> {
  const active = await db('generation_tasks')
    .where({ type: 'video' })
    .whereNotNull('external_task_id')
    .whereIn('status', ['queued', 'running']);
  if (active.length === 0) return { checked: 0, updated: 0 };

  const remote = await listSeedanceTasks({
    pageSize: Math.min(active.length, 500),
    taskIds: active.map((task) => task.external_task_id),
  });
  let updated = 0;

  for (const item of remote.items) {
    const local = active.find((task) => task.external_task_id === item.id);
    if (!local) continue;
    await db('generation_tasks').where({ id: local.id }).update({
      remote_status: item.status,
      response_json: JSON.stringify(item),
      update_time: Date.now(),
    });
    updated++;
  }
  return { checked: active.length, updated };
}

/**
 * Query multiple tasks at once (batch).
 */
export async function getBatchTaskStatus(
  ids: string[],
): Promise<Record<string, unknown>[]> {
  return db('generation_tasks').whereIn('id', ids);
}

/**
 * Cancel a queued task or delete a completed/failed task.
 */
export async function cancelTask(taskId: string): Promise<void> {
  const task = await db('generation_tasks').where({ id: taskId }).first();
  if (!task) throw new Error('Task not found');

  if (!task.external_task_id) {
    await db('generation_tasks').where({ id: taskId }).update({
      status: 'cancelled',
      remote_status: 'cancelled',
      error_message: 'Cancelled before submission',
      update_time: Date.now(),
    });
    emitStatus(taskId, 'cancelled');
    return;
  }

  const provider = await getDefaultProvider('video');
  if (!provider) throw new Error('No video provider configured');

  const remote = await querySeedanceTask(provider.apiKey, task.external_task_id);
  if (remote.status === 'running') {
    throw new Error('Seedance does not support cancelling a running task');
  }
  if (remote.status !== 'queued') {
    throw new Error(`Only queued tasks can be cancelled (current: ${remote.status})`);
  }

  const cancelled = await cancelOrDeleteSeedanceTask(provider.apiKey, task.external_task_id);
  if (!cancelled) throw new Error('Seedance rejected the cancel request');

  await db('generation_tasks').where({ id: taskId }).update({
    status: 'cancelled',
    remote_status: 'cancelled',
    error_message: null,
    completed_time: Date.now(),
    update_time: Date.now(),
  });
  emitStatus(taskId, 'cancelled');
}

/** Retry a video generation from its persisted local request. */
export async function retryVideoTask(taskId: string): Promise<string> {
  const task = await db('generation_tasks').where({ id: taskId, type: 'video' }).first();
  if (!task) throw new Error('Video task not found');
  if (!['error', 'cancelled'].includes(task.status)) {
    throw new Error('Only a failed or cancelled video task can be retried');
  }
  const params = parseSubmitVideoParams(task.request_json);
  if (!params) throw new Error('Video task cannot be retried because its original request is unavailable');
  return submitVideoGeneration(params);
}

function parseSubmitVideoParams(value: unknown): SubmitVideoParams | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = JSON.parse(value) as Partial<SubmitVideoParams>;
    if (
      typeof parsed.projectId !== 'string' || typeof parsed.storyboardId !== 'string'
      || typeof parsed.prompt !== 'string' || !Array.isArray(parsed.references)
    ) return null;
    return parsed as SubmitVideoParams;
  } catch {
    return null;
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  const task = await db('generation_tasks').where({ id: taskId }).first();
  if (!task) throw new Error('Task not found');
  if (['pending', 'queued', 'running'].includes(task.status)) {
    throw new Error('Active tasks cannot be deleted');
  }

  if (task.external_task_id && ['succeeded', 'failed', 'expired'].includes(task.remote_status)) {
    const provider = await getDefaultProvider('video');
    if (provider) {
      const deleted = await cancelOrDeleteSeedanceTask(provider.apiKey, task.external_task_id);
      if (!deleted) throw new Error('Seedance rejected the delete request');
    }
  }

  await db('generation_tasks').where({ id: taskId }).del();
}

export async function resumeVideoTasks(): Promise<void> {
  const tasks = await db('generation_tasks')
    .where({ type: 'video' })
    .whereIn('status', ['queued', 'running'])
    .whereNotNull('external_task_id');

  for (const task of tasks) {
    resumeExistingTask(task).catch((err) => {
      console.error(`[VideoService] Failed to resume task ${task.id}:`, err);
    });
  }
}

async function resumeExistingTask(task: VideoTaskRow): Promise<void> {
  const provider = await getDefaultProvider('video');
  if (!provider) return;

  try {
    const { videoUrl, lastFrameUrl } = await pollUntilDone(
      provider.apiKey,
      task.external_task_id,
      task.id,
      emitStatus,
    );
    const stableVideoUrl = await persistRemoteVideo(videoUrl, task.project_id, task.id);
    await completeTask(task, stableVideoUrl, videoUrl, lastFrameUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db('generation_tasks').where({ id: task.id }).update({
      status: 'error',
      error_message: message,
      remote_status: inferRemoteStatus(message),
      completed_time: Date.now(),
      update_time: Date.now(),
    });
    emitStatus(task.id, 'error', { error: message });
  }
}

async function completeTask(
  task: VideoTaskRow,
  stableVideoUrl: string,
  remoteVideoUrl: string,
  lastFrameUrl?: string,
): Promise<void> {
  await db('generation_tasks').where({ id: task.id }).update({
    status: 'done',
    remote_status: 'succeeded',
    result_url: stableVideoUrl,
    result_url_remote: remoteVideoUrl,
    last_frame_url: lastFrameUrl || null,
    completed_time: Date.now(),
    update_time: Date.now(),
  });

  if (task.storyboard_id) {
    await db('storyboards').where({ id: task.storyboard_id }).update({
      video_url: stableVideoUrl,
      last_frame_url: lastFrameUrl || null,
      status: 'done',
      update_time: Date.now(),
    });
  }
  emitStatus(task.id, 'done', { videoUrl: stableVideoUrl });
}

async function persistRemoteVideo(
  remoteUrl: string,
  projectId: string,
  taskId: string,
): Promise<string> {
  const response = await fetch(remoteUrl);
  if (!response.ok) {
    throw new Error(`Failed to persist Seedance result (${response.status})`);
  }

  const relativeDir = path.join('generated', projectId);
  const outputDir = path.join(process.cwd(), 'data', 'projects', relativeDir);
  fs.mkdirSync(outputDir, { recursive: true });
  const filename = `${taskId}.mp4`;
  const outputPath = path.join(outputDir, filename);
  fs.writeFileSync(outputPath, Buffer.from(await response.arrayBuffer()));

  const tosUrl = await uploadResultToTos(outputPath, projectId, filename);
  if (tosUrl) return tosUrl;
  return `/storage/${relativeDir.replace(/\\/g, '/')}/${filename}`;
}

async function uploadResultToTos(
  filePath: string,
  projectId: string,
  filename: string,
): Promise<string | null> {
  const tos = loadAppConfig().storage?.tos;
  if (!tos) return null;

  const client = new TosClient({
    accessKeyId: tos.accessKeyId,
    accessKeySecret: tos.accessKeySecret,
    endpoint: tos.endpoint,
    region: tos.region,
  });
  const prefix = (tos.resultPrefix || 'drama-engine').replace(/^\/+|\/+$/g, '');
  const key = `${prefix}/${projectId}/${filename}`;
  await client.putObjectFromFile({
    bucket: tos.bucket,
    key,
    filePath,
    contentType: 'video/mp4',
  });
  return `${tos.publicBaseUrl.replace(/\/+$/, '')}/${key}`;
}

function inferRemoteStatus(message: string): string | null {
  if (message.includes('expired')) return 'expired';
  if (message.includes('cancelled')) return 'cancelled';
  if (message.includes('failed')) return 'failed';
  return null;
}
