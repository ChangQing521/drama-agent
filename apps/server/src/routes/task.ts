import { Router } from 'express';
import { fail, ok } from '../utils/response';
import { listUnifiedTasks } from '../tasks/UnifiedTaskProjection';
import db from '../db/knex';
import { cancelImageTask, retryImageTask } from '../ai/imageService';
import { cancelTask as cancelVideoTask, retryVideoTask } from '../ai/videoService';
import { cancelPipeline, retryPipeline } from '../canvas/PipelineRunner';
import { retryProductionTask, transitionProductionTask } from '../production/ProductionRunService';
import { productionRunExecutor } from '../production/ProductionRunExecutor';

const router = Router();

router.get('/', async (req, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
  if (!projectId) return fail(res, 'projectId is required', 'VALIDATION_ERROR', 400);
  ok(res, await listUnifiedTasks(projectId));
});

type TaskSource = 'production' | 'generation' | 'pipeline';

router.post('/:source/:sourceId/:command', async (req, res) => {
  const source = req.params.source as TaskSource;
  const sourceId = req.params.sourceId;
  const command = req.params.command;
  const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
  if (!['production', 'generation', 'pipeline'].includes(source) || !['cancel', 'retry'].includes(command)) {
    return fail(res, 'Unknown task command', 'VALIDATION_ERROR', 400);
  }
  if (!projectId) return fail(res, 'projectId is required', 'VALIDATION_ERROR', 400);

  try {
    const result = await executeTaskCommand(source, sourceId, command as 'cancel' | 'retry', projectId);
    ok(res, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes('not found') ? 404 : 409;
    fail(res, message, status === 404 ? 'NOT_FOUND' : 'INVALID_STATE', status);
  }
});

async function executeTaskCommand(
  source: TaskSource,
  sourceId: string,
  command: 'cancel' | 'retry',
  projectId: string,
): Promise<Record<string, unknown>> {
  if (source === 'production') {
    const task = await db('production_run_tasks as task')
      .join('production_runs as run', 'run.id', 'task.run_id')
      .select('task.id', 'task.run_id')
      .where('task.id', sourceId)
      .where('run.project_id', projectId)
      .first();
    if (!task) throw new Error('Production task not found');
    if (command === 'cancel') {
      await transitionProductionTask(task.run_id, task.id, 'cancelled', 'Cancelled by user');
      return { cancelled: true };
    }
    await retryProductionTask(task.run_id, task.id);
    productionRunExecutor.start(task.run_id);
    return { retried: true, runId: task.run_id };
  }

  if (source === 'generation') {
    const task = await db('generation_tasks').where({ id: sourceId, project_id: projectId }).first();
    if (!task) throw new Error('Generation task not found');
    if (command === 'cancel') {
      if (task.type === 'image') await cancelImageTask(sourceId);
      else await cancelVideoTask(sourceId);
      return { cancelled: true };
    }
    const replacementId = task.type === 'image'
      ? await retryImageTask(sourceId)
      : await retryVideoTask(sourceId);
    return { retried: true, replacementId };
  }

  const pipeline = await db('pipeline_runs').where({ id: sourceId, project_id: projectId }).first();
  if (!pipeline) throw new Error('Pipeline not found');
  if (command === 'cancel') {
    await cancelPipeline(sourceId);
    return { cancelled: true };
  }
  const replacement = await retryPipeline(sourceId);
  return { retried: true, replacementId: replacement.pipelineId };
}

export default router;
