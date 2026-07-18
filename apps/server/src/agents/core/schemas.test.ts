import { describe, expect, it } from 'vitest';
import { parseDecisionResult, parseSupervisionResult } from './schemas';

describe('Agent output schemas', () => {
  it('accepts a valid decision result', () => {
    expect(parseDecisionResult({
      intent: 'generate_storyboard',
      confidence: 0.95,
      tasks: [{
        id: 'task_1',
        type: 'storyboard',
        description: 'Generate scene 1 storyboard',
        params: { sceneNumber: 1 },
      }],
      needsClarification: false,
      clarificationQuestion: null,
    })).toMatchObject({ intent: 'generate_storyboard', confidence: 0.95 });
  });

  it('rejects decision results with malformed task fields', () => {
    expect(() => parseDecisionResult({
      intent: 'generate_storyboard',
      confidence: 1.2,
      tasks: [{
        id: 'task_1',
        type: 'unknown',
        description: '',
        params: [],
      }],
      needsClarification: false,
      clarificationQuestion: null,
    })).toThrow('Decision agent output failed schema validation');
  });

  it('rejects supervision issues without actionable suggestions', () => {
    expect(() => parseSupervisionResult({
      verdict: 'revise',
      score: 75,
      checks: {
        format: { passed: true, notes: '' },
        consistency: { passed: true, notes: '' },
        quality: { passed: false, notes: 'Needs more detail' },
        executability: { passed: true, notes: '' },
      },
      issues: [{
        severity: 'warning',
        location: 'panels[2].imagePrompt',
        description: 'Missing lighting description',
        suggestion: '',
      }],
      summary: 'Needs revision',
    })).toThrow('Supervision agent output failed schema validation');
  });
});
