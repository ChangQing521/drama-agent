import { describe, expect, it } from 'vitest';
import {
  assertMemoryIsolationKeyProject,
  createMemoryIsolationKey,
  resolveMemoryIsolationKey,
} from '../MemoryScope';

describe('memory isolation keys', () => {
  it('creates stable production and per-agent keys', () => {
    expect(createMemoryIsolationKey('project-1', { scope: 'production' }))
      .toBe('project-1:production');
    expect(createMemoryIsolationKey('project-1', { scope: 'agent', agentType: 'storyboard', episodeNumber: 2 }))
      .toBe('project-1:agent:storyboard:2');
  });

  it('honours project-local explicit keys and rejects cross-project keys', () => {
    expect(resolveMemoryIsolationKey('project-1', 'script', {
      isolationKey: 'project-1:production',
    })).toBe('project-1:production');

    expect(() => assertMemoryIsolationKeyProject('project-1', 'project-12:production'))
      .toThrow('isolationKey must belong');
  });
});
