import type { AgentContext } from './AgentContext';
import { addMessage } from './AgentContext';
import { runDecisionAgent, type DecisionTask, type DecisionResult } from './DecisionAgent';
import { runSupervisionAgent, type SupervisionResult } from './SupervisionAgent';
import { executeScriptTask } from '../executors/ScriptExecutor';
import { executeDirectorTask } from '../executors/DirectorExecutor';
import { executeStoryboardTask } from '../executors/StoryboardExecutor';
import { executeAssetTask } from '../executors/AssetExecutor';
import { createMemoryIsolationKey, retrieveMemories, storeMessage } from '../../memory';
import type { AgentType } from '@drama-engine/shared';
import {
  emitAgentExecutionEvent,
  type AgentExecutionEventHandler,
} from './AgentExecutionEvents';

/**
 * Maximum number of supervision retry rounds before giving up.
 */
const MAX_SUPERVISION_RETRIES = 2;

/**
 * Final result returned by the orchestrator after the full pipeline.
 */
export interface AgentExecutionResult {
  /** Whether the pipeline completed successfully */
  success: boolean;
  /** The decision result from the decision layer */
  decision: DecisionResult;
  /** Per-task results keyed by task ID */
  taskResults: Record<string, TaskExecutionResult>;
  /** Final supervision results keyed by task ID */
  supervisions: Record<string, SupervisionResult>;
  /** Any error that caused the pipeline to fail */
  error?: string;
}

/**
 * Result of executing a single task.
 */
export interface TaskExecutionResult {
  /** The task that was executed */
  task: DecisionTask;
  /** Raw JSON output from the executor */
  output: string;
  /** Whether the output passed supervision */
  approved: boolean;
  /** Number of supervision rounds for this task */
  supervisionRounds: number;
}

export interface AgentExecutionOptions {
  onEvent?: AgentExecutionEventHandler;
}

/**
 * Execute the full three-layer agent pipeline:
 *
 *   Decision -> Execution -> Supervision
 *
 * 1. The decision agent parses user intent and produces tasks.
 * 2. Each task is dispatched to the appropriate executor.
 * 3. The supervision agent reviews each executor's output.
 * 4. If supervision says "revise", the executor re-runs with feedback.
 * 5. If supervision says "reject", the task is marked as failed.
 *
 * @param context     - The agent context (mutated with messages)
 * @param userMessage - The user's natural language input
 * @returns The full execution result
 */
export async function executeAgent(
  context: AgentContext,
  userMessage: string,
  options: AgentExecutionOptions = {},
): Promise<AgentExecutionResult> {
  // --- Memory: Retrieve relevant memories before execution ---
  try {
    const isolationKey = createMemoryIsolationKey(context.projectId, { scope: 'production' });
    const memories = await retrieveMemories({
      isolationKey,
      query: userMessage,
      topK: 5,
    });

    if (memories.length > 0) {
      const memoryContext = memories
        .map((m) => `[记忆/${m.type}] ${m.content}`)
        .join('\n');
      addMessage(context, 'system', `相关记忆:\n${memoryContext}`);
    }
  } catch (err) {
    // Don't block the pipeline on memory retrieval failures
    console.warn('[AgentOrchestrator] Memory retrieval failed:', err);
  }

  // --- Layer 1: Decision ---
  let decision: DecisionResult;
  try {
    await emitAgentExecutionEvent(options.onEvent, { type: 'decision_started', sessionId: context.sessionId });
    console.log(`[AgentOrchestrator] Running decision agent...`);
    decision = await runDecisionAgent(context, userMessage);
    console.log(`[AgentOrchestrator] Decision result: intent=${decision.intent}, tasks=${decision.tasks.length}`);
    await emitAgentExecutionEvent(options.onEvent, { type: 'decision_completed', sessionId: context.sessionId, decision });
  } catch (err) {
    const errorMsg = `Decision agent failed: ${err instanceof Error ? err.message : String(err)}`;
    console.error(`[AgentOrchestrator] ${errorMsg}`);
    addMessage(context, 'system', errorMsg);
    const result = {
      success: false,
      decision: { intent: 'unknown', confidence: 0, tasks: [], needsClarification: false, clarificationQuestion: null },
      taskResults: {},
      supervisions: {},
      error: errorMsg,
    };
    await emitAgentExecutionEvent(options.onEvent, { type: 'execution_failed', sessionId: context.sessionId, error: errorMsg });
    return result;
  }

  // If the decision agent needs clarification, return early
  if (decision.needsClarification) {
    const result = {
      success: true,
      decision,
      taskResults: {},
      supervisions: {},
    };
    await emitAgentExecutionEvent(options.onEvent, { type: 'execution_completed', sessionId: context.sessionId, success: true });
    return result;
  }

  // If no tasks were produced, return early
  if (decision.tasks.length === 0) {
    const result = {
      success: true,
      decision,
      taskResults: {},
      supervisions: {},
    };
    await emitAgentExecutionEvent(options.onEvent, { type: 'execution_completed', sessionId: context.sessionId, success: true });
    return result;
  }

  // --- Layer 2 & 3: Execute + Supervise each task ---
  const taskResults: Record<string, TaskExecutionResult> = {};
  const supervisions: Record<string, SupervisionResult> = {};

  for (const task of decision.tasks) {
    const result = await executeAndSuperviseTask(context, task, options.onEvent);
    taskResults[task.id] = result.execution;
    supervisions[task.id] = result.finalSupervision;

    // --- Memory: Store executor result as memory ---
    if (result.execution.output) {
      try {
        await storeMessage(
          context.projectId,
          task.type as AgentType,
          {
            id: '',
            role: 'agent',
            content: result.execution.output,
            agentType: task.type as AgentType,
            timestamp: Date.now(),
          },
        );
        await storeMessage(
          context.projectId,
          task.type as AgentType,
          {
            id: '',
            role: 'agent',
            content: result.execution.output,
            agentType: task.type as AgentType,
            timestamp: Date.now(),
          },
          { scope: 'production' },
        );
      } catch (err) {
        console.warn(`[AgentOrchestrator] Failed to store memory for task ${task.id}:`, err);
      }
    }

    await emitAgentExecutionEvent(options.onEvent, {
      type: 'task_completed',
      sessionId: context.sessionId,
      task,
      approved: result.execution.approved,
      output: result.execution.output,
      outputPreview: result.execution.output.slice(0, 500),
      supervision: result.finalSupervision,
      supervisionRounds: result.execution.supervisionRounds,
    });
  }

  const allApproved = Object.values(taskResults).every((r) => r.approved);

  const executionResult = {
    success: allApproved,
    decision,
    taskResults,
    supervisions,
    error: allApproved ? undefined : 'One or more tasks failed supervision',
  };
  await emitAgentExecutionEvent(options.onEvent, {
    type: 'execution_completed',
    sessionId: context.sessionId,
    success: executionResult.success,
    error: executionResult.error,
  });
  return executionResult;
}

/**
 * Execute a single task and run the supervision loop.
 */
async function executeAndSuperviseTask(
  context: AgentContext,
  task: DecisionTask,
  onEvent?: AgentExecutionEventHandler,
): Promise<{ execution: TaskExecutionResult; finalSupervision: SupervisionResult }> {
  let lastOutput = '';
  let supervision: SupervisionResult | null = null;
  let rounds = 0;

  for (let attempt = 0; attempt <= MAX_SUPERVISION_RETRIES; attempt++) {
    rounds = attempt + 1;

    // --- Execute ---
    try {
      await emitAgentExecutionEvent(onEvent, { type: 'task_started', sessionId: context.sessionId, task, attempt: rounds });
      lastOutput = await dispatchTask(context, task);
    } catch (err) {
      const errorMsg = `Executor "${task.type}" failed: ${err instanceof Error ? err.message : String(err)}`;
      addMessage(context, 'system', errorMsg);

      return {
        execution: { task, output: '', approved: false, supervisionRounds: rounds },
        finalSupervision: createFailedSupervision(errorMsg),
      };
    }

    // --- Supervise ---
    try {
      await emitAgentExecutionEvent(onEvent, { type: 'supervision_started', sessionId: context.sessionId, task, attempt: rounds });
      supervision = await runSupervisionAgent(context, task.type, lastOutput);
      await emitAgentExecutionEvent(onEvent, { type: 'supervision_completed', sessionId: context.sessionId, task, result: supervision });
    } catch (err) {
      console.warn(`[AgentOrchestrator] Supervision failed for task ${task.id}: ${err}`);
      const technicalFailure = createFailedSupervision('Supervision agent error — output requires manual review');
      await emitAgentExecutionEvent(onEvent, { type: 'supervision_completed', sessionId: context.sessionId, task, result: technicalFailure });
      return {
        execution: { task, output: lastOutput, approved: false, supervisionRounds: rounds },
        finalSupervision: technicalFailure,
      };
    }

    if (supervision.verdict === 'pass') {
      return {
        execution: { task, output: lastOutput, approved: true, supervisionRounds: rounds },
        finalSupervision: supervision,
      };
    }

    if (supervision.verdict === 'manual_review' || supervision.verdict === 'technical_failure') {
      return {
        execution: { task, output: lastOutput, approved: false, supervisionRounds: rounds },
        finalSupervision: supervision,
      };
    }

    // verdict === 'revise': loop again with feedback in context
    addMessage(
      context,
      'system',
      `监督层要求修改任务 ${task.id}。问题：${supervision.issues.map((i) => i.description).join('; ')}`,
    );
  }

  // Exhausted retries — return the last output with its supervision
  return {
    execution: { task, output: lastOutput, approved: false, supervisionRounds: rounds },
    finalSupervision: supervision ?? createFailedSupervision('Max supervision retries exceeded'),
  };
}

/**
 * Dispatch a task to the correct executor based on its type.
 */
async function dispatchTask(
  context: AgentContext,
  task: DecisionTask,
): Promise<string> {
  switch (task.type) {
    case 'script':
      return executeScriptTask(context, task);
    case 'director':
      return executeDirectorTask(context, task);
    case 'storyboard':
      return executeStoryboardTask(context, task);
    case 'asset':
      return executeAssetTask(context, task);
    default:
      throw new Error(`Unknown task type: ${task.type}`);
  }
}

/**
 * Create a failed supervision result for error cases.
 */
function createFailedSupervision(reason: string): SupervisionResult {
  return {
    verdict: 'technical_failure',
    score: 0,
    checks: {
      format: { passed: false, notes: reason },
      consistency: { passed: false, notes: '' },
      quality: { passed: false, notes: '' },
      executability: { passed: false, notes: '' },
    },
    issues: [
      {
        severity: 'error',
        location: 'orchestrator',
        description: reason,
        suggestion: '检查 AI 提供商配置或重试',
      },
    ],
    summary: reason,
  };
}
