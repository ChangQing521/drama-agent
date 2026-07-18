import { ref, readonly } from 'vue';
import { useAgentSocket } from './useAgentSocket';
import { runPipelineRequest, linkTailFramesRequest } from '../api/client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PipelineStep {
  storyboardId: string;
  type: 'image' | 'video';
  prompt: string;
  aspectRatio?: string;
}

export interface PipelineStepResult {
  storyboardId: string;
  type: 'image' | 'video';
  taskId: string;
}

export interface PipelineProgress {
  pipelineId: string | null;
  totalSteps: number;
  completedSteps: number;
  currentStep: PipelineStep | null;
  status: 'idle' | 'running' | 'done' | 'error';
  error: string | null;
  results: PipelineStepResult[];
}

export interface TailFrameProgress {
  status: 'idle' | 'running' | 'done' | 'error';
  linkedCount: number;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

export function usePipelineRunner() {
  const { socket } = useAgentSocket();

  // --- Pipeline state ---
  const progress = ref<PipelineProgress>({
    pipelineId: null,
    totalSteps: 0,
    completedSteps: 0,
    currentStep: null,
    status: 'idle',
    error: null,
    results: [],
  });

  // --- Tail frame state ---
  const tailFrameProgress = ref<TailFrameProgress>({
    status: 'idle',
    linkedCount: 0,
    error: null,
  });

  // --- Socket listeners (set up once) ---
  let listenersAttached = false;

  function attachListeners(): void {
    if (listenersAttached) return;
    listenersAttached = true;

    socket.on('pipeline:start', (data: { pipelineId: string; totalSteps: number }) => {
      progress.value = {
        pipelineId: data.pipelineId,
        totalSteps: data.totalSteps,
        completedSteps: 0,
        currentStep: null,
        status: 'running',
        error: null,
        results: [],
      };
    });

    socket.on('pipeline:step', (data: { pipelineId: string; index: number; step: PipelineStep; taskId: string }) => {
      progress.value.completedSteps = data.index + 1;
      progress.value.currentStep = data.step;
      progress.value.results.push({
        storyboardId: data.step.storyboardId,
        type: data.step.type,
        taskId: data.taskId,
      });
    });

    socket.on('pipeline:done', (data: { pipelineId: string; steps: PipelineStepResult[] }) => {
      progress.value.status = 'done';
      progress.value.completedSteps = data.steps.length;
      progress.value.currentStep = null;
      progress.value.results = data.steps;
    });

    socket.on('pipeline:error', (data: { pipelineId: string; index: number; error: string }) => {
      progress.value.status = 'error';
      progress.value.error = data.error;
    });

    // Tail frame events
    socket.on('tailframe:start', () => {
      tailFrameProgress.value = { status: 'running', linkedCount: 0, error: null };
    });

    socket.on('tailframe:linked', () => {
      tailFrameProgress.value.linkedCount++;
    });

    socket.on('tailframe:done', (data: { linkedCount: number }) => {
      tailFrameProgress.value.status = 'done';
      tailFrameProgress.value.linkedCount = data.linkedCount;
    });

    socket.on('tailframe:error', (data: { error: string }) => {
      tailFrameProgress.value.error = data.error;
    });
  }

  // --- Actions ---

  /**
   * Submit a pipeline run. Steps are executed server-side sequentially.
   * Progress is tracked via Socket.IO events.
   */
  async function startPipeline(projectId: string, steps: PipelineStep[]): Promise<void> {
    attachListeners();

    // Reset state
    progress.value = {
      pipelineId: null,
      totalSteps: steps.length,
      completedSteps: 0,
      currentStep: null,
      status: 'running',
      error: null,
      results: [],
    };

    try {
      await runPipelineRequest(projectId, steps);
    } catch (err) {
      progress.value.status = 'error';
      progress.value.error = err instanceof Error ? err.message : String(err);
    }
  }

  /**
   * Trigger tail frame linking for an episode.
   */
  async function linkTailFrames(projectId: string, episodeNumber: number): Promise<void> {
    attachListeners();

    tailFrameProgress.value = { status: 'running', linkedCount: 0, error: null };

    try {
      await linkTailFramesRequest(projectId, episodeNumber);
    } catch (err) {
      tailFrameProgress.value.status = 'error';
      tailFrameProgress.value.error = err instanceof Error ? err.message : String(err);
    }
  }

  function resetPipeline(): void {
    progress.value = {
      pipelineId: null,
      totalSteps: 0,
      completedSteps: 0,
      currentStep: null,
      status: 'idle',
      error: null,
      results: [],
    };
  }

  function resetTailFrame(): void {
    tailFrameProgress.value = { status: 'idle', linkedCount: 0, error: null };
  }

  return {
    progress: readonly(progress),
    tailFrameProgress: readonly(tailFrameProgress),
    startPipeline,
    linkTailFrames,
    resetPipeline,
    resetTailFrame,
  };
}
