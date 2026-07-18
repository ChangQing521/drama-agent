import { generateText } from '../../ai/providers/openai-compatible';
import { extractJson } from '../../utils/json';
import { resolveSkillProfile } from '../skills/SkillProfileService';
import { addMessage, type AgentContext } from '../core/AgentContext';
import type { DecisionTask } from '../core/DecisionAgent';

/**
 * Execute a storyboard task — convert directorial directives into
 * image/video prompts for AI generation.
 *
 * @param context - The current agent context
 * @param task    - The decision task to execute
 * @returns The raw JSON string produced by the AI
 */
export async function executeStoryboardTask(
  context: AgentContext,
  task: DecisionTask,
): Promise<string> {
  const { skill, provider } = await resolveSkillProfile('storyboard', 'execution');

  const prompt = buildPrompt(task);

  const result = await generateText(prompt, provider, {
    system: skill.content,
    temperature: 0.6,
    maxTokens: 4096,
  });

  addMessage(context, 'agent', result.text, 'storyboard');

  const parsed = extractJson(result.text);
  return parsed !== null ? JSON.stringify(parsed) : result.text;
}

function buildPrompt(task: DecisionTask): string {
  const paramsStr = JSON.stringify(task.params, null, 2);
  return [
    `## 任务`,
    task.description,
    ``,
    `## 导演指令`,
    '```json',
    paramsStr,
    '```',
    ``,
    `请将导演指令转化为分镜面板（含 imagePrompt 和 videoPrompt），返回 JSON 格式。`,
  ].join('\n');
}
