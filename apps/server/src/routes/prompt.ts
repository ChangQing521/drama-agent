import { Router } from 'express';
import { z } from 'zod';
import db from '../db/knex';
import { generateText } from '../ai/providers/openai-compatible';
import { getDefaultProvider } from '../ai/provider-router';
import { loadSkill } from '../agents/skills/SkillLoader';
import { ok, fail } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();

const videoPromptSchema = z.object({
  projectId: z.string().min(1),
  storyboardId: z.string().min(1),
  model: z.string().optional(),
  mode: z.enum(['multi-reference', 'first-last-frame', 'single-image', 'text-only', 'wan-2.6']).default('multi-reference'),
  style: z.string().max(200).optional(),
  save: z.boolean().default(true),
});

const batchVideoPromptSchema = z.object({
  projectId: z.string().min(1),
  storyboardIds: z.array(z.string().min(1)).min(1).max(20),
  model: z.string().optional(),
  mode: z.enum(['multi-reference', 'first-last-frame', 'single-image', 'text-only', 'wan-2.6']).default('multi-reference'),
  style: z.string().max(200).optional(),
  save: z.boolean().default(true),
});

router.post('/video', validate(videoPromptSchema), async (req, res) => {
  const result = await generatePromptForStoryboard(req.body);
  if (!result.ok) {
    fail(res, result.error, result.code ?? 'PROMPT_GENERATION_ERROR', result.status ?? 400);
    return;
  }
  ok(res, result.data);
});

router.post('/video/batch', validate(batchVideoPromptSchema), async (req, res) => {
  const results = [];
  for (const storyboardId of req.body.storyboardIds) {
    const result = await generatePromptForStoryboard({ ...req.body, storyboardId });
    results.push(result.ok ? result.data : { storyboardId, error: result.error });
  }
  ok(res, { results });
});

async function generatePromptForStoryboard(params: z.infer<typeof videoPromptSchema>): Promise<
  | { ok: true; data: { storyboardId: string; prompt: string } }
  | { ok: false; error: string; code?: string; status?: number }
> {
  const provider = await getDefaultProvider('text');
  if (!provider) {
    return { ok: false, error: '请先配置默认文本模型 Provider', code: 'NO_TEXT_PROVIDER', status: 400 };
  }

  const storyboard = await db('storyboards')
    .select('storyboards.*', 'scripts.project_id', 'scripts.title as script_title')
    .join('scripts', 'storyboards.script_id', 'scripts.id')
    .where('storyboards.id', params.storyboardId)
    .andWhere('scripts.project_id', params.projectId)
    .first();

  if (!storyboard) {
    return { ok: false, error: 'Storyboard not found', code: 'NOT_FOUND', status: 404 };
  }

  const [characters, scene, props] = await Promise.all([
    loadCharacters(storyboard.character_ids),
    storyboard.scene_id ? db('scenes').where({ id: storyboard.scene_id }).first() : null,
    loadProps(storyboard.prop_ids),
  ]);

  const system = loadSkill('execution', 'video_prompt_generation').content;
  const prompt = buildVideoPromptInput({
    storyboard,
    characters,
    scene,
    props,
    model: params.model?.trim() || 'auto',
    mode: params.mode,
    style: params.style?.trim() || '电影感短剧',
  });

  const { text } = await generateText(prompt, provider, {
    system,
    temperature: 0.45,
    maxTokens: 1800,
  });

  const cleaned = text.trim();
  if (params.save) {
    await db('storyboards')
      .where({ id: params.storyboardId })
      .update({ video_prompt: cleaned, update_time: Date.now() });
  }

  return { ok: true, data: { storyboardId: params.storyboardId, prompt: cleaned } };
}

async function loadCharacters(rawIds: unknown) {
  const ids = parseIdArray(rawIds);
  if (ids.length === 0) return [];
  return db('characters').whereIn('id', ids).select('id', 'name', 'description', 'appearance', 'personality', 'image_url');
}

async function loadProps(rawIds: unknown) {
  const ids = parseIdArray(rawIds);
  if (ids.length === 0) return [];
  return db('props').whereIn('id', ids).select('id', 'name', 'description', 'image_url');
}

function parseIdArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value !== 'string' || value.length === 0) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function buildVideoPromptInput(input: {
  storyboard: Record<string, unknown>;
  characters: Array<Record<string, unknown>>;
  scene: Record<string, unknown> | null;
  props: Array<Record<string, unknown>>;
  model: string;
  mode: string;
  style: string;
}): string {
  const { storyboard, characters, scene, props, model, mode, style } = input;
  const assets = [
    ...characters.map((item, index) => formatAsset(index + 1, 'role', item)),
    ...(scene ? [formatAsset(characters.length + 1, 'scene', scene)] : []),
    ...props.map((item, index) => formatAsset(characters.length + (scene ? 1 : 0) + index + 1, 'prop', item)),
  ];

  const videoDesc = [
    storyboard.action ? `画面描述：${storyboard.action}` : null,
    storyboard.shot_type ? `景别：${storyboard.shot_type}` : null,
    storyboard.camera_angle ? `机位：${storyboard.camera_angle}` : null,
    storyboard.camera_movement ? `运镜：${storyboard.camera_movement}` : null,
    storyboard.emotion ? `情绪：${storyboard.emotion}` : null,
    storyboard.dialogue ? `台词：${storyboard.dialogue}` : null,
    storyboard.narration ? `旁白：${storyboard.narration}` : null,
    storyboard.duration ? `时长：${storyboard.duration}s` : null,
    storyboard.image_prompt ? `已有图片提示词：${storyboard.image_prompt}` : null,
  ].filter(Boolean).join('；');

  return [
    `模型名称：${model}`,
    `生成模式：${mode}`,
    `项目风格：${style}`,
    `剧集：第${storyboard.episode_number}集 ${storyboard.script_title ?? ''}`,
    `分镜编号：${storyboard.scene_number}`,
    '',
    '资产信息：',
    assets.length ? assets.join('\n') : '无明确关联资产',
    '',
    '分镜信息：',
    `<storyboardItem videoDesc="${escapeXmlAttribute(videoDesc || '无')}" duration="${storyboard.duration ?? ''}" shouldGenerateImage="${storyboard.image_url ? 'true' : 'false'}"></storyboardItem>`,
    '',
    '请根据上述信息生成一个可直接用于视频生成模型的提示词。',
  ].join('\n');
}

function formatAsset(index: number, type: string, item: Record<string, unknown>): string {
  const detail = [item.description, item.appearance, item.personality].filter(Boolean).join('，');
  const imageMark = item.image_url ? `，参考图：@图${index}` : '';
  return `@图${index} [${String(item.id)}, ${type}, ${String(item.name)}] ${detail}${imageMark}`;
}

function escapeXmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default router;
