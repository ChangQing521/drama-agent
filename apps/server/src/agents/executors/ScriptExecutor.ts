import { generateText } from '../../ai/providers/openai-compatible';
import { extractJson } from '../../utils/json';
import { resolveSkillProfile } from '../skills/SkillProfileService';
import { addMessage, type AgentContext } from '../core/AgentContext';
import type { DecisionTask } from '../core/DecisionAgent';

/**
 * Execute a script-related task (write, revise, or analyze a script).
 *
 * Loads the script_execution skill, sends the task description as prompt,
 * and returns the raw JSON response from the AI.
 *
 * @param context - The current agent context
 * @param task    - The decision task to execute
 * @returns The raw JSON string produced by the AI
 */
export async function executeScriptTask(
  context: AgentContext,
  task: DecisionTask,
): Promise<string> {
  const { skill, provider } = await resolveSkillProfile('script', 'execution');

  const prompt = buildPrompt(task);

  const result = await generateText(prompt, provider, {
    system: skill.content,
    temperature: 0.7,
    maxTokens: 4096,
  });

  addMessage(context, 'agent', result.text, 'script');

  const parsed = extractJson(result.text);
  return parsed !== null ? JSON.stringify(parsed) : result.text;
}

function buildPrompt(task: DecisionTask): string {
  const paramsStr = JSON.stringify(task.params, null, 2);
  return [
    `## 任务`,
    task.description,
    ``,
    `## 参数`,
    '```json',
    paramsStr,
    '```',
    ``,
    `请按照技能规范生成剧本，返回 JSON 格式。`,
  ].join('\n');
}
