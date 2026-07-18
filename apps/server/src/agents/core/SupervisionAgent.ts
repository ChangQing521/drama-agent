import { generateText } from '../../ai/providers/openai-compatible';
import { extractJson } from '../../utils/json';
import { resolveSkillProfile } from '../skills/SkillProfileService';
import { addMessage, type AgentContext } from './AgentContext';
import { parseSupervisionResult, type SupervisionResult } from './schemas';

export type { SupervisionResult } from './schemas';
export type SupervisionVerdict = SupervisionResult['verdict'];
export type SupervisionIssue = SupervisionResult['issues'][number];
export type SupervisionCheckResult = SupervisionResult['checks']['format'];

/**
 * Run the supervision agent to review an executor's output.
 *
 * @param context      - The current agent context
 * @param executorType - Which executor produced the output (e.g. "script", "storyboard")
 * @param executorOutput - The raw JSON output from the executor
 * @returns Structured SupervisionResult
 */
export async function runSupervisionAgent(
  context: AgentContext,
  executorType: string,
  executorOutput: string,
): Promise<SupervisionResult> {
  const { skill, provider } = await resolveSkillProfile('supervision', 'supervision', {
    category: 'supervision', name: resolveSupervisionSkill(executorType),
  });

  const prompt = [
    `## 待审查的执行层输出`,
    `执行器类型: ${executorType}`,
    ``,
    `### 输出内容`,
    '```json',
    executorOutput,
    '```',
    ``,
    `请按照监督规范审查以上输出，返回 JSON 格式的审查结果。`,
  ].join('\n');

  const result = await generateText(prompt, provider, {
    system: skill.content,
    temperature: 0.2,
    maxTokens: 2048,
  });

  // Record the supervision response
  addMessage(context, 'agent', result.text, toAgentType(executorType));

  // Parse the JSON
  const parsed = extractJson(result.text);
  if (!parsed) {
    throw new Error(`Supervision agent did not return valid JSON. Response: ${result.text.slice(0, 200)}`);
  }

  return parseSupervisionResult(parsed);
}

function resolveSupervisionSkill(executorType: string): string {
  switch (executorType) {
    case 'script': return 'script_supervision';
    case 'asset': return 'asset_supervision';
    case 'storyboard': return 'storyboard_supervision';
    default: return 'generation_supervision';
  }
}

function toAgentType(executorType: string): 'script' | 'director' | 'storyboard' | 'asset' {
  return ['script', 'director', 'storyboard', 'asset'].includes(executorType)
    ? executorType as 'script' | 'director' | 'storyboard' | 'asset'
    : 'director';
}
