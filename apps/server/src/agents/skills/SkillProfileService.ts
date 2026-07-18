import db from '../../db/knex';
import { buildProviderConfig, getDefaultProvider, type ProviderConfig } from '../../ai/provider-router';
import { loadSkill, type Skill } from './SkillLoader';

export type AgentProfileType = 'decision' | 'script' | 'director' | 'storyboard' | 'asset' | 'supervision';
export type AgentProfileStage = 'decision' | 'execution' | 'supervision';

export interface ProfileFallback { category: string; name: string; }

const FALLBACKS: Record<AgentProfileType, ProfileFallback> = {
  decision: { category: 'decision', name: 'script_decision' },
  script: { category: 'execution', name: 'script_execution' },
  director: { category: 'execution', name: 'director_execution' },
  storyboard: { category: 'execution', name: 'storyboard_execution' },
  asset: { category: 'execution', name: 'asset_execution' },
  supervision: { category: 'supervision', name: 'generation_supervision' },
};

export async function resolveSkillProfile(
  agentType: AgentProfileType,
  stage: AgentProfileStage,
  fallback?: ProfileFallback,
): Promise<{ skill: Skill; provider: ProviderConfig; profileId: string | null }> {
  const profile = await db('agent_skill_profiles')
    .where({ agent_type: agentType, stage, is_active: 1 })
    .orderBy('update_time', 'desc')
    .first();
  const selected = profile
    ? { category: profile.skill_category as string, name: profile.skill_name as string }
    : fallback ?? FALLBACKS[agentType];
  const skill = loadSkill(selected.category, selected.name);
  const provider = await resolveProfileProvider(profile);
  if (!provider) throw new Error('No text AI provider configured. Please add a provider in settings.');
  return { skill, provider, profileId: profile?.id ?? null };
}

async function resolveProfileProvider(profile: Record<string, unknown> | undefined): Promise<ProviderConfig | null> {
  if (profile?.provider_id) {
    const row = await db('ai_providers').where({ id: profile.provider_id }).first();
    if (!row) throw new Error(`Configured profile provider ${profile.provider_id} was not found`);
    const provider = buildProviderConfig(row);
    return profile.model ? { ...provider, model: profile.model as string } : provider;
  }
  const provider = await getDefaultProvider('text');
  return profile?.model && provider ? { ...provider, model: profile.model as string } : provider;
}
