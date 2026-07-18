import type { AgentType } from '@drama-engine/shared';

export type MemoryScope = 'project' | 'production' | 'agent';

export interface MemoryIsolationOptions {
  scope?: MemoryScope;
  agentType?: AgentType;
  episodeNumber?: number;
  isolationKey?: string;
}

/**
 * Build the canonical key used to isolate memories inside a project.
 *
 * Formats:
 * - project:    {projectId}:project
 * - production: {projectId}:production[:episode]
 * - agent:      {projectId}:agent:{agentType}[:episode]
 */
export function createMemoryIsolationKey(
  projectId: string,
  options: Omit<MemoryIsolationOptions, 'isolationKey'> = {},
): string {
  if (!projectId) throw new Error('projectId is required for memory isolation');

  const scope = options.scope ?? 'agent';
  const parts = [projectId, scope];

  if (scope === 'agent') {
    if (!options.agentType) {
      throw new Error('agentType is required for agent memory isolation');
    }
    parts.push(options.agentType);
  }

  if (options.episodeNumber !== undefined) {
    if (!Number.isInteger(options.episodeNumber) || options.episodeNumber < 1) {
      throw new Error('episodeNumber must be a positive integer');
    }
    parts.push(String(options.episodeNumber));
  }

  return parts.join(':');
}

/** Ensure a caller cannot use a memory key belonging to another project. */
export function assertMemoryIsolationKeyProject(projectId: string, isolationKey: string): void {
  if (!isolationKey.startsWith(`${projectId}:`)) {
    throw new Error('isolationKey must belong to the supplied projectId');
  }
}

/** Resolve a caller override or the standard per-agent key. */
export function resolveMemoryIsolationKey(
  projectId: string,
  agentType: AgentType,
  options: MemoryIsolationOptions = {},
): string {
  if (options.isolationKey) {
    assertMemoryIsolationKeyProject(projectId, options.isolationKey);
    return options.isolationKey;
  }

  return createMemoryIsolationKey(projectId, {
    scope: options.scope ?? 'agent',
    agentType: options.agentType ?? agentType,
    episodeNumber: options.episodeNumber,
  });
}
