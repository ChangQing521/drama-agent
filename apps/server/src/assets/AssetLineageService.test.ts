import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';
import { createTestDb, destroyTestDb } from '../__tests__/setup';

let db: Knex;
let tmpDir: string;
let service: typeof import('./AssetLineageService');

describe('AssetLineageService', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ db, tmpDir } = createTestDb());
    await db.migrate.latest();
    await db('projects').insert({ id: 'project-1', name: 'Lineage', create_time: 1, update_time: 1 });
    vi.doMock('../db/knex', () => ({ default: db }));
    service = await import('./AssetLineageService');
  });
  afterEach(async () => destroyTestDb(db, tmpDir));

  it('keeps one current version while retaining version history', async () => {
    await service.recordAssetVersion({ projectId: 'project-1', assetType: 'character', assetId: 'hero', snapshot: { name: 'A' } });
    await service.recordAssetVersion({ projectId: 'project-1', assetType: 'character', assetId: 'hero', snapshot: { name: 'B' } });
    await expect(service.listAssetVersions('project-1', 'character', 'hero')).resolves.toEqual([
      expect.objectContaining({ version_number: 2, is_current: 1 }),
      expect.objectContaining({ version_number: 1, is_current: 0 }),
    ]);
  });

  it('replaces storyboard references atomically when source links change', async () => {
    await db('characters').insert([
      { id: 'hero', project_id: 'project-1', name: 'Hero', create_time: 1 },
      { id: 'heroine', project_id: 'project-1', name: 'Heroine', create_time: 1 },
    ]);
    await db('scenes').insert({ id: 'street', project_id: 'project-1', name: 'Street', create_time: 1 });
    await db('props').insert({ id: 'sword', project_id: 'project-1', name: 'Sword', create_time: 1 });
    await service.syncStoryboardReferences({ projectId: 'project-1', storyboardId: 'shot-1', characterIds: ['hero'], sceneId: 'street', propIds: ['sword'] });
    await service.syncStoryboardReferences({ projectId: 'project-1', storyboardId: 'shot-1', characterIds: ['heroine'], propIds: [] });
    await expect(db('asset_references').where({ source_id: 'shot-1' }).orderBy('target_id')).resolves.toEqual([
      expect.objectContaining({ target_type: 'character', target_id: 'heroine' }),
    ]);
  });

  it('rejects references that point at another project', async () => {
    await db('projects').insert({ id: 'project-2', name: 'Other', create_time: 1, update_time: 1 });
    await db('characters').insert({ id: 'other-hero', project_id: 'project-2', name: 'Other', create_time: 1 });
    await expect(service.syncStoryboardReferences({
      projectId: 'project-1', storyboardId: 'shot-1', characterIds: ['other-hero'], propIds: [],
    })).rejects.toThrow('does not belong to project');
  });

  it('prevents deleting an asset while a storyboard reference remains', async () => {
    await db('characters').insert({ id: 'hero', project_id: 'project-1', name: 'Hero', create_time: 1 });
    await service.syncStoryboardReferences({ projectId: 'project-1', storyboardId: 'shot-1', characterIds: ['hero'], propIds: [] });
    await expect(service.assertAssetIsDeletable('project-1', 'character', 'hero'))
      .rejects.toThrow('referenced by 1 storyboard');
    await service.removeStoryboardReferences('project-1', 'shot-1');
    await expect(service.assertAssetIsDeletable('project-1', 'character', 'hero')).resolves.toBeUndefined();
  });
});
