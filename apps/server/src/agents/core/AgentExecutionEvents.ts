import type { AgentType } from '@drama-engine/shared';
import type { DecisionResult, DecisionTask, SupervisionResult } from './schemas';

export type AgentExecutionEvent =
  | { type: 'decision_started'; sessionId: string }
  | { type: 'decision_completed'; sessionId: string; decision: DecisionResult }
  | { type: 'task_started'; sessionId: string; task: DecisionTask; attempt: number }
  | { type: 'supervision_started'; sessionId: string; task: DecisionTask; attempt: number }
  | { type: 'supervision_completed'; sessionId: string; task: DecisionTask; result: SupervisionResult }
  | {
    type: 'task_completed'; sessionId: string; task: DecisionTask; approved: boolean;
    output: string; outputPreview: string; supervision: SupervisionResult; supervisionRounds: number;
  }
  | { type: 'execution_completed'; sessionId: string; success: boolean; error?: string }
  | { type: 'execution_failed'; sessionId: string; error: string; taskType?: AgentType };

export type AgentExecutionEventHandler = (event: AgentExecutionEvent) => void | Promise<void>;

/** Event observers are best-effort and must never interrupt a production run. */
export async function emitAgentExecutionEvent(
  handler: AgentExecutionEventHandler | undefined,
  event: AgentExecutionEvent,
): Promise<void> {
  if (!handler) return;
  try {
    await handler(event);
  } catch (error) {
    console.warn('[AgentExecutionEvents] Event observer failed:', error);
  }
}
