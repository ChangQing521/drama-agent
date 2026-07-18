import { describe, expect, it, vi } from 'vitest';

const transport = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('axios', () => ({
  default: { create: () => transport },
}));

import { commandUnifiedTask, listUnifiedTasks } from './client';

describe('production workspace API client', () => {
  it('loads the unified task projection for a project', async () => {
    const tasks = [{ id: 'production:task-1', status: 'waiting_approval' }];
    transport.get.mockResolvedValueOnce({ data: tasks });

    await expect(listUnifiedTasks('project-1')).resolves.toEqual(tasks);
    expect(transport.get).toHaveBeenCalledWith('/tasks', { params: { projectId: 'project-1' } });
  });

  it('sends a source-aware task command with the project scope', async () => {
    transport.post.mockResolvedValueOnce({ data: { cancelled: true } });
    await commandUnifiedTask({ source: 'pipeline', sourceId: 'pipeline-1', projectId: 'project-1' }, 'cancel');
    expect(transport.post).toHaveBeenCalledWith('/tasks/pipeline/pipeline-1/cancel', { projectId: 'project-1' });
  });
});
