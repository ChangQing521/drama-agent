import { v4 as uuidv4 } from 'uuid';
import type { AgentType, AgentMessage, AgentMessageRole } from '@drama-engine/shared';

/**
 * An AgentContext holds the conversation history for an agent session.
 * It is passed through the decision -> execution -> supervision pipeline.
 */
export interface AgentContext {
  /** Unique session ID */
  sessionId: string;
  /** Project this context belongs to */
  projectId: string;
  /** Full message history for this session */
  messages: AgentMessage[];
  /** Arbitrary key-value metadata carried through the pipeline */
  metadata: Record<string, unknown>;
}

/**
 * Create a fresh AgentContext for a new agent session.
 *
 * @param projectId - The project this context belongs to
 * @param metadata  - Optional initial metadata
 */
export function createAgentContext(
  projectId: string,
  metadata: Record<string, unknown> = {},
): AgentContext {
  return {
    sessionId: uuidv4(),
    projectId,
    messages: [],
    metadata,
  };
}

/**
 * Append a message to the context's message history.
 *
 * @param context - The AgentContext to mutate
 * @param role    - Message role (user, assistant, system, agent)
 * @param content - Message text content
 * @param agentType - Optional agent type that produced this message
 * @returns The newly created AgentMessage
 */
export function addMessage(
  context: AgentContext,
  role: AgentMessageRole,
  content: string,
  agentType?: AgentType,
): AgentMessage {
  const message: AgentMessage = {
    id: uuidv4(),
    role,
    content,
    agentType,
    timestamp: Date.now(),
  };

  context.messages.push(message);
  return message;
}
