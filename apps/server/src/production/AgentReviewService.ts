import { v4 as uuid } from 'uuid';
import type { DecisionTask, SupervisionResult } from '../agents/core/schemas';
import { createProductionRun, recordProductionTaskOutput } from './ProductionRunService';

export interface AgentReviewInput {
  projectId: string;
  sessionId: string;
  task: DecisionTask;
  output: string;
  supervision: SupervisionResult;
  supervisionRounds: number;
}

/**
 * Creates a durable, approval-gated review task for an Agent result. The
 * browser receives only a notification; the complete output and supervision
 * record remain in the production-run audit trail.
 */
export async function createAgentReviewRun(input: AgentReviewInput): Promise<{ runId: string; taskId: string }> {
  const taskId = uuid();
  const context = {
    provenance: {
      agentSessionId: input.sessionId,
      agentTaskId: input.task.id,
      agentType: input.task.type,
      supervisionRounds: input.supervisionRounds,
    },
    task: input.task,
    supervision: input.supervision,
  };
  const created = await createProductionRun({
    projectId: input.projectId,
    name: 'Agent 输出复核',
    source: 'agent',
    context,
    tasks: [{
      id: taskId,
      kind: 'manual',
      title: `复核 Agent 任务 ${input.task.id}`,
      input: context,
      requiresApproval: true,
    }],
  });
  await recordProductionTaskOutput(created.id, taskId, {
    output: input.output,
    supervision: input.supervision,
  });
  return { runId: created.id, taskId };
}
