import { generateText } from '../../ai/providers/openai-compatible';
import { extractJson } from '../../utils/json';
import { resolveSkillProfile } from '../skills/SkillProfileService';
import { addMessage, type AgentContext } from '../core/AgentContext';
import type { DecisionTask } from '../core/DecisionAgent';

/**
 * Execute an asset task — generate character, scene, or prop descriptions
 * with AI-ready image prompts.
 *
 * @param context - The current agent context
 * @param task    - The decision task to execute
 * @returns The raw JSON string produced by the AI
 */
export async function executeAssetTask(
  context: AgentContext,
  task: DecisionTask,
): Promise<string> {
  const { skill, provider } = await resolveSkillProfile('asset', 'execution');

  const prompt = buildPrompt(task);

  const result = await generateText(prompt, provider, {
    system: skill.content,
    temperature: 0.7,
    maxTokens: 4096,
  });

  addMessage(context, 'agent', result.text, 'asset');

  const parsed = extractJson(result.text);
  return parsed !== null ? JSON.stringify(parsed) : result.text;
}

function buildPrompt(task: DecisionTask): string {
  const paramsStr = JSON.stringify(task.params, null, 2);
  return [
    `## 任务`,
    task.description,
    ``,
    `## 输入信息`,
    '```json',
    paramsStr,
    '```',
    ``,
    `请根据输入信息生成角色/场景/道具资产描述，返回 JSON 格式。`,
  ].join('\n');
}
