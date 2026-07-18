import { generateText } from '../../ai/providers/openai-compatible';
import { extractJson } from '../../utils/json';
import { resolveSkillProfile } from '../skills/SkillProfileService';
import { addMessage, type AgentContext } from '../core/AgentContext';
import type { DecisionTask } from '../core/DecisionAgent';

/**
 * Execute a director task — convert script content into directorial shot directives.
 *
 * @param context - The current agent context
 * @param task    - The decision task to execute
 * @returns The raw JSON string produced by the AI
 */
export async function executeDirectorTask(
  context: AgentContext,
  task: DecisionTask,
): Promise<string> {
  const { skill, provider } = await resolveSkillProfile('director', 'execution');

  const prompt = buildPrompt(task);

  const result = await generateText(prompt, provider, {
    system: skill.content,
    temperature: 0.5,
    maxTokens: 4096,
  });

  addMessage(context, 'agent', result.text, 'director');

  const parsed = extractJson(result.text);
  return parsed !== null ? JSON.stringify(parsed) : result.text;
}

function buildPrompt(task: DecisionTask): string {
  const paramsStr = JSON.stringify(task.params, null, 2);
  return [
    `## 任务`,
    task.description,
    ``,
    `## 剧本内容`,
    '```json',
    paramsStr,
    '```',
    ``,
    `请将剧本转化为导演分镜指令，返回 JSON 格式。`,
  ].join('\n');
}
