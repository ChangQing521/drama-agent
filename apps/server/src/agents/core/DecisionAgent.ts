import { generateText } from '../../ai/providers/openai-compatible';
import { extractJson } from '../../utils/json';
import { resolveSkillProfile } from '../skills/SkillProfileService';
import { addMessage, type AgentContext } from './AgentContext';
import { parseDecisionResult, type DecisionResult } from './schemas';

export type { DecisionResult, DecisionTask } from './schemas';

/**
 * Run the decision agent to parse user intent and produce execution tasks.
 *
 * Loads the script_decision skill as the system prompt, sends the user's
 * message, and parses the JSON response.
 *
 * @param context - The current agent context (will be mutated with new messages)
 * @param userMessage - The user's natural language input
 * @returns Parsed DecisionResult
 */
export async function runDecisionAgent(
  context: AgentContext,
  userMessage: string,
): Promise<DecisionResult> {
  // Record the user message
  addMessage(context, 'user', userMessage);

  const { skill, provider } = await resolveSkillProfile('decision', 'decision');

  // Build the prompt with conversation history
  const historyText = context.messages
    .filter((m) => m.role !== 'system')
    .map((m) => `[${m.role}] ${m.content}`)
    .join('\n\n');

  const prompt = `以下是对话历史：\n\n${historyText}\n\n请根据最新的用户消息，分析意图并返回 JSON。`;

  // Call the AI
  console.log(`[DecisionAgent] Calling AI with provider ${provider.name}, model ${provider.model}`);
  const result = await generateText(prompt, provider, {
    system: skill.content,
    temperature: 0.3,
    maxTokens: 1024,
  });
  console.log(`[DecisionAgent] AI response length: ${result.text.length}`);

  // Record the assistant response
  addMessage(context, 'assistant', result.text);

  // Parse the JSON from the response
  const parsed = extractJson(result.text);
  if (!parsed) {
    console.error(`[DecisionAgent] Failed to parse JSON from response: ${result.text.slice(0, 500)}`);
    throw new Error(`Decision agent did not return valid JSON. Response: ${result.text.slice(0, 200)}`);
  }

  const validated = parseDecisionResult(parsed);
  console.log(`[DecisionAgent] Parsed intent: ${validated.intent}, tasks: ${validated.tasks.length}`);
  return validated;
}
