import { describe, expect, it, vi } from 'vitest';
import { emitAgentExecutionEvent } from './AgentExecutionEvents';

describe('agent execution events', () => {
  it('delivers structured events to the observer', async () => {
    const observer = vi.fn();
    await emitAgentExecutionEvent(observer, { type: 'decision_started', sessionId: 'session-1' });
    expect(observer).toHaveBeenCalledWith({ type: 'decision_started', sessionId: 'session-1' });
  });

  it('does not propagate observer errors into agent execution', async () => {
    await expect(emitAgentExecutionEvent(() => {
      throw new Error('socket unavailable');
    }, { type: 'execution_completed', sessionId: 'session-1', success: true })).resolves.toBeUndefined();
  });
});
