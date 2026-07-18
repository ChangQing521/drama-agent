import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate';
import { ok } from '../utils/response';
import { runPipeline } from '../canvas/PipelineRunner';
import { linkTailFrames } from '../canvas/TailFrameService';

const router = Router();

// --- Pipeline run ---

const pipelineStepSchema = z.object({
  storyboardId: z.string().min(1),
  type: z.enum(['image', 'video']),
  prompt: z.string().min(1),
  aspectRatio: z.enum(['16:9', '9:16', '1:1']).optional(),
});

const pipelineRunSchema = z.object({
  projectId: z.string().min(1),
  steps: z.array(pipelineStepSchema).min(1),
});

router.post('/run', validate(pipelineRunSchema), async (req, res) => {
  const { projectId, steps } = req.body;
  const result = await runPipeline(projectId, steps);
  ok(res, result, 202);
});

// --- Tail frame linking ---

const tailFrameSchema = z.object({
  projectId: z.string().min(1),
  episodeNumber: z.number().int().min(1),
});

router.post('/link-tail-frames', validate(tailFrameSchema), async (req, res) => {
  const { projectId, episodeNumber } = req.body;
  const result = await linkTailFrames(projectId, episodeNumber);
  ok(res, result);
});

export default router;
