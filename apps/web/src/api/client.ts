import axios from 'axios';
import type { CreateProjectInput } from '@drama-engine/shared';

const client = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

export async function getProjects(): Promise<unknown> {
  const { data } = await client.get('/projects');
  return data;
}

export async function createProject(input: CreateProjectInput): Promise<unknown> {
  const { data } = await client.post('/projects', input);
  return data;
}

export async function deleteProject(id: string): Promise<unknown> {
  const { data } = await client.delete(`/projects/${id}`);
  return data;
}

export async function getStoryboards(projectId: string, episodeNumber?: number): Promise<unknown> {
  const params: Record<string, string> = { projectId };
  if (episodeNumber) params.episodeNumber = String(episodeNumber);
  const { data } = await client.get('/storyboards', { params });
  return data;
}

export async function updateStoryboard(
  id: string,
  updates: {
    imagePrompt?: string;
    videoPrompt?: string;
    status?: 'pending' | 'generating' | 'done' | 'error';
  },
): Promise<unknown> {
  const { data } = await client.patch(`/storyboards/${id}`, updates);
  return data;
}

export type VideoPromptMode = 'multi-reference' | 'first-last-frame' | 'single-image' | 'text-only' | 'wan-2.6';

export async function generateVideoPrompt(params: {
  projectId: string;
  storyboardId: string;
  model?: string;
  mode: VideoPromptMode;
  style?: string;
  save?: boolean;
}): Promise<{ storyboardId: string; prompt: string }> {
  const { data } = await client.post('/prompts/video', params, { timeout: 120000 });
  return data;
}

export async function batchGenerateVideoPrompts(params: {
  projectId: string;
  storyboardIds: string[];
  model?: string;
  mode: VideoPromptMode;
  style?: string;
  save?: boolean;
}): Promise<{ results: Array<{ storyboardId: string; prompt?: string; error?: string }> }> {
  const { data } = await client.post('/prompts/video/batch', params, { timeout: 240000 });
  return data;
}

// --- Agent ---

export async function executeAgent(
  projectId: string,
  userMessage: string,
  metadata?: Record<string, unknown>,
): Promise<{ sessionId: string; status: string }> {
  const { data } = await client.post('/agent/execute', { projectId, userMessage, metadata });
  return data;
}

// --- Scripts ---

export async function getScripts(projectId: string): Promise<unknown> {
  const { data } = await client.get('/scripts', { params: { projectId } });
  return data;
}

export async function importScript(
  projectId: string,
  title: string,
  content: string,
  episodeNumber: number,
): Promise<unknown> {
  const { data } = await client.post('/scripts/import', { projectId, title, content, episodeNumber });
  return data;
}

export async function updateScript(
  id: string,
  updates: { content?: string; status?: string; structuredData?: unknown; title?: string; episodeNumber?: number },
): Promise<unknown> {
  const { data } = await client.patch(`/scripts/${id}`, updates);
  return data;
}

export async function deleteScript(id: string): Promise<unknown> {
  const { data } = await client.delete(`/scripts/${id}`);
  return data;
}

// --- Pipeline ---

interface PipelineStep {
  storyboardId: string;
  type: 'image' | 'video';
  prompt: string;
  aspectRatio?: string;
}

export async function runPipelineRequest(
  projectId: string,
  steps: PipelineStep[],
): Promise<{ pipelineId: string; steps: Array<{ storyboardId: string; type: string; taskId: string }> }> {
  const { data } = await client.post('/pipeline/run', { projectId, steps });
  return data;
}

export async function linkTailFramesRequest(
  projectId: string,
  episodeNumber: number,
): Promise<{ linkedCount: number }> {
  const { data } = await client.post('/pipeline/link-tail-frames', { projectId, episodeNumber });
  return data;
}

// --- Upload ---

export async function uploadImage(file: File): Promise<{ url: string; filename: string }> {
  return uploadMediaFile('image', file);
}

export interface UploadedMedia {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

export async function uploadMediaFile(
  type: 'image' | 'video' | 'audio',
  file: File,
): Promise<UploadedMedia> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await client.post(`/upload/${type}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: type === 'video' ? 240000 : 60000,
  });
  return data;
}

export interface MediaAsset {
  id: string;
  project_id: string;
  name: string;
  type: 'image' | 'video' | 'audio';
  url: string;
  mime_type: string | null;
  size: number | null;
  create_time: number;
}

export async function listMediaAssets(projectId: string): Promise<MediaAsset[]> {
  const { data } = await client.get('/media-assets', { params: { projectId } });
  return data;
}

export async function createMediaAsset(input: {
  projectId: string;
  name: string;
  type: 'image' | 'video' | 'audio';
  url: string;
  mimeType?: string;
  size?: number;
}): Promise<MediaAsset> {
  const { data } = await client.post('/media-assets', input);
  return data;
}

export async function deleteMediaAsset(id: string): Promise<void> {
  await client.delete(`/media-assets/${id}`);
}

// --- Video Generation (Seedance 2.0) ---

export interface VideoReference {
  type: 'scene' | 'character' | 'prop' | 'video' | 'audio';
  assetId: string;
  url: string;
  role?: 'reference_image' | 'first_frame' | 'last_frame';
}

export interface VideoGenerationParams {
  projectId: string;
  storyboardId: string;
  prompt: string;
  references?: VideoReference[];
  ratio?: '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | '21:9' | 'adaptive';
  duration?: number;
  resolution?: '480p' | '720p' | '1080p' | '4k';
  model?: string;
  generateAudio?: boolean;
  returnLastFrame?: boolean;
}

export async function submitVideoGeneration(params: VideoGenerationParams): Promise<{ taskId: string }> {
  const { data } = await client.post('/generate/video', params);
  return data;
}

export interface BatchVideoStep {
  storyboardId: string;
  prompt: string;
  references?: VideoReference[];
  ratio?: '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | '21:9' | 'adaptive';
  duration?: number;
  resolution?: '480p' | '720p' | '1080p' | '4k';
  model?: string;
  generateAudio?: boolean;
  returnLastFrame?: boolean;
}

export async function submitBatchVideo(
  projectId: string,
  steps: BatchVideoStep[],
): Promise<{ pipelineId: string; tasks: Array<{ storyboardId: string; taskId: string }> }> {
  const { data } = await client.post('/generate/video/batch', { projectId, steps });
  return data;
}

export async function getTaskStatus(taskId: string): Promise<Record<string, unknown>> {
  const { data } = await client.get(`/generate/tasks/${taskId}`);
  return data;
}

export async function getBatchTaskStatus(ids: string[]): Promise<Record<string, unknown>[]> {
  const { data } = await client.post('/generate/tasks/batch', { ids });
  return data;
}

export interface GenerationTask {
  id: string;
  project_id: string;
  storyboard_id: string | null;
  status: 'pending' | 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  remote_status: string | null;
  model: string | null;
  result_url: string | null;
  error_message: string | null;
  create_time: number;
  update_time: number;
}

export async function listGenerationTasks(
  projectId: string,
  type = 'video',
): Promise<GenerationTask[]> {
  const { data } = await client.get('/generate', { params: { projectId, type } });
  return data;
}

export async function cancelGenerationTask(taskId: string): Promise<void> {
  await client.post(`/generate/tasks/${taskId}/cancel`);
}

export async function deleteGenerationTask(taskId: string): Promise<void> {
  await client.delete(`/generate/tasks/${taskId}`);
}

export async function reconcileGenerationTasks(): Promise<{ checked: number; updated: number }> {
  const { data } = await client.post('/generate/tasks/reconcile');
  return data;
}

// --- Production workspace ---

export interface UnifiedTask {
  id: string;
  source: 'production' | 'generation' | 'pipeline';
  sourceId: string;
  projectId: string;
  runId: string | null;
  title: string;
  kind: string;
  status: 'queued' | 'running' | 'waiting_approval' | 'succeeded' | 'failed' | 'cancelled';
  statusReason: string | null;
  createdAt: number;
  updatedAt: number;
  actions: Array<'start' | 'retry' | 'cancel' | 'approve' | 'reject'>;
}

export async function listUnifiedTasks(projectId: string): Promise<UnifiedTask[]> {
  const { data } = await client.get('/tasks', { params: { projectId } });
  return data;
}

export async function reviewProductionTask(
  runId: string,
  taskId: string,
  approval: 'approved' | 'rejected',
  reason?: string,
): Promise<void> {
  await client.post(`/production-runs/${runId}/tasks/${taskId}/review`, { approval, reason });
}

export async function retryProductionTask(runId: string, taskId: string): Promise<void> {
  await client.post(`/production-runs/${runId}/tasks/${taskId}/retry`);
}

export async function commandUnifiedTask(
  task: Pick<UnifiedTask, 'source' | 'sourceId' | 'projectId'>,
  command: 'cancel' | 'retry',
): Promise<void> {
  await client.post(`/tasks/${task.source}/${task.sourceId}/${command}`, { projectId: task.projectId });
}
