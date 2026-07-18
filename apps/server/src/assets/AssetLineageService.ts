import { v4 as uuid } from 'uuid';
import db from '../db/knex';

export type VersionedAssetType = 'character' | 'scene' | 'prop' | 'media';

export async function recordAssetVersion(input: {
  projectId: string;
  assetType: VersionedAssetType;
  assetId: string;
  snapshot: Record<string, unknown>;
  sourceUrl?: string | null;
}): Promise<{ id: string; versionNumber: number }> {
  const now = Date.now();
  const id = uuid();
  return db.transaction(async (trx) => {
    const previous = await trx('asset_versions')
      .where({ project_id: input.projectId, asset_type: input.assetType, asset_id: input.assetId })
      .max<{ maxVersion: number | null }>({ maxVersion: 'version_number' })
      .first();
    const versionNumber = Number(previous?.maxVersion ?? 0) + 1;
    await trx('asset_versions')
      .where({ project_id: input.projectId, asset_type: input.assetType, asset_id: input.assetId })
      .update({ is_current: 0 });
    await trx('asset_versions').insert({
      id,
      project_id: input.projectId,
      asset_type: input.assetType,
      asset_id: input.assetId,
      version_number: versionNumber,
      is_current: 1,
      source_url: input.sourceUrl ?? null,
      snapshot: JSON.stringify(input.snapshot),
      create_time: now,
    });
    return { id, versionNumber };
  });
}

export async function listAssetVersions(
  projectId: string,
  assetType: VersionedAssetType,
  assetId: string,
): Promise<Record<string, unknown>[]> {
  return db('asset_versions')
    .where({ project_id: projectId, asset_type: assetType, asset_id: assetId })
    .orderBy('version_number', 'desc');
}

export async function syncStoryboardReferences(input: {
  projectId: string;
  storyboardId: string;
  characterIds: string[];
  sceneId?: string | null;
  propIds: string[];
}): Promise<void> {
  const targets = [
    ...input.characterIds.map((id) => ({ targetType: 'character', targetId: id, role: 'character' })),
    ...(input.sceneId ? [{ targetType: 'scene', targetId: input.sceneId, role: 'scene' }] : []),
    ...input.propIds.map((id) => ({ targetType: 'prop', targetId: id, role: 'prop' })),
  ];
  await assertReferenceTargetsBelongToProject(input.projectId, targets);
  await db.transaction(async (trx) => {
    await trx('asset_references').where({ project_id: input.projectId, source_type: 'storyboard', source_id: input.storyboardId }).del();
    if (targets.length) {
      await trx('asset_references').insert(targets.map((target) => ({
        id: uuid(), project_id: input.projectId, source_type: 'storyboard', source_id: input.storyboardId,
        target_type: target.targetType, target_id: target.targetId, role: target.role, create_time: Date.now(),
      })));
    }
  });
}

export async function validateStoryboardReferenceTargets(input: {
  projectId: string;
  characterIds: string[];
  sceneId?: string | null;
  propIds: string[];
}): Promise<void> {
  const targets = [
    ...input.characterIds.map((id) => ({ targetType: 'character', targetId: id })),
    ...(input.sceneId ? [{ targetType: 'scene', targetId: input.sceneId }] : []),
    ...input.propIds.map((id) => ({ targetType: 'prop', targetId: id })),
  ];
  await assertReferenceTargetsBelongToProject(input.projectId, targets);
}

export async function assertAssetIsDeletable(
  projectId: string,
  assetType: Exclude<VersionedAssetType, 'media'>,
  assetId: string,
): Promise<void> {
  const references = await listAssetReferences(projectId, assetType, assetId);
  if (references.length > 0) {
    throw new Error(`Asset is referenced by ${references.length} storyboard task(s)`);
  }
}

export async function listAssetReferences(
  projectId: string,
  assetType: VersionedAssetType,
  assetId: string,
): Promise<Record<string, unknown>[]> {
  return db('asset_references')
    .where({ project_id: projectId, target_type: assetType, target_id: assetId })
    .orderBy('create_time', 'desc');
}

export async function removeStoryboardReferences(projectId: string, storyboardId: string): Promise<void> {
  await db('asset_references').where({ project_id: projectId, source_type: 'storyboard', source_id: storyboardId }).del();
}

async function assertReferenceTargetsBelongToProject(
  projectId: string,
  targets: Array<{ targetType: string; targetId: string }>,
): Promise<void> {
  const tableByType: Record<string, string> = { character: 'characters', scene: 'scenes', prop: 'props' };
  for (const target of targets) {
    const table = tableByType[target.targetType];
    const match = table && await db(table).where({ id: target.targetId, project_id: projectId }).first('id');
    if (!match) throw new Error(`Referenced ${target.targetType} does not belong to project`);
  }
}

export function parseStoredIdList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((id): id is string => typeof id === 'string');
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
