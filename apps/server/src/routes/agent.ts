import { Router } from 'express';
import { z } from 'zod';
import { createAgentContext, addMessage } from '../agents/core/AgentContext';
import { executeAgent } from '../agents/core/AgentOrchestrator';
import type { AgentExecutionEvent } from '../agents/core/AgentExecutionEvents';
import { ok } from '../utils/response';
import { validate } from '../middleware/validate';
import { getIO } from '../socket/io';
import { createAgentReviewRun } from '../production/AgentReviewService';

const router = Router();

const executeSchema = z.object({
  projectId: z.string().min(1),
  userMessage: z.string().min(1).max(10000),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/**
 * POST /api/agent/execute
 *
 * Kicks off the three-layer agent pipeline asynchronously.
 * Returns 202 immediately with a sessionId.
 * Progress is streamed to the client via Socket.IO events:
 *   agent:start, agent:thinking, agent:decision,
 *   agent:executing, agent:result, agent:supervising,
 *   agent:supervision, agent:done, agent:error
 */
router.post('/execute', validate(executeSchema), async (req, res) => {
  const { projectId, userMessage, metadata } = req.body;

  const context = createAgentContext(projectId, metadata ?? {});
  const { sessionId } = context;

  // Respond immediately — execution happens in the background
  ok(res, { sessionId, status: 'started' }, 202);

  // Run the agent pipeline in the background
  console.log(`[AgentRoute] Starting agent session ${sessionId} for project ${projectId}`);
  runAgentWithStreaming(context, userMessage).then(() => {
    console.log(`[AgentRoute] Session ${sessionId} completed`);
  }).catch((err) => {
    console.error(`[AgentRoute] Unhandled error for session ${sessionId}:`, err);
    getIO()?.emit('agent:error', {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
});

/**
 * Run the agent pipeline and emit Socket.IO events at each stage.
 *
 * The executeAgent function is a single call, but we wrap it to emit
 * lifecycle events so the frontend can show real-time progress.
 */
async function runAgentWithStreaming(
  context: import('../agents/core/AgentContext').AgentContext,
  userMessage: string,
): Promise<void> {
  const { sessionId } = context;
  const io = getIO();
  console.log(`[AgentRoute] runAgentWithStreaming called for session ${sessionId}`);

  // Emit start event
  io?.emit('agent:start', { sessionId, projectId: context.projectId, userMessage });

  try {
    await executeAgent(context, userMessage, {
      onEvent: (event) => emitStreamingEvent(io, event, context.projectId),
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    addMessage(context, 'system', `Pipeline error: ${errorMsg}`);
    io?.emit('agent:error', { sessionId, error: errorMsg });
  }
}

async function emitStreamingEvent(
  io: ReturnType<typeof getIO>,
  event: AgentExecutionEvent,
  projectId: string,
): Promise<void> {
  switch (event.type) {
    case 'decision_started':
      io?.emit('agent:thinking', { sessionId: event.sessionId, phase: 'decision' });
      return;
    case 'decision_completed':
      io?.emit('agent:decision', {
        sessionId: event.sessionId,
        intent: event.decision.intent,
        confidence: event.decision.needsClarification ? 0 : event.decision.confidence,
        taskCount: event.decision.tasks.length,
        needsClarification: event.decision.needsClarification,
        clarificationQuestion: event.decision.clarificationQuestion,
      });
      return;
    case 'task_started':
      io?.emit('agent:executing', { sessionId: event.sessionId, taskId: event.task.id, taskType: event.task.type, description: event.task.description, attempt: event.attempt });
      return;
    case 'supervision_started':
      io?.emit('agent:supervising', { sessionId: event.sessionId, taskId: event.task.id, attempt: event.attempt });
      return;
    case 'supervision_completed':
      io?.emit('agent:supervision', { sessionId: event.sessionId, taskId: event.task.id, verdict: event.result.verdict, score: event.result.score, summary: event.result.summary, issueCount: event.result.issues.length });
      return;
    case 'task_completed':
      if (!event.approved && ['manual_review', 'technical_failure'].includes(event.supervision.verdict)) {
        const review = await createAgentReviewRun({
          projectId,
          sessionId: event.sessionId,
          task: event.task,
          output: event.output,
          supervision: event.supervision,
          supervisionRounds: event.supervisionRounds,
        });
        io?.emit('agent:review-created', {
          sessionId: event.sessionId,
          taskId: event.task.id,
          runId: review.runId,
          reviewTaskId: review.taskId,
          summary: event.supervision.summary,
        });
      }
      io?.emit('agent:result', { sessionId: event.sessionId, taskId: event.task.id, approved: event.approved, supervisionRounds: event.supervisionRounds, outputPreview: event.outputPreview });
      return;
    case 'execution_completed':
      io?.emit('agent:done', { sessionId: event.sessionId, success: event.success, error: event.error });
      return;
    case 'execution_failed':
      io?.emit('agent:error', { sessionId: event.sessionId, error: event.error, taskType: event.taskType });
  }
}



export default router;
