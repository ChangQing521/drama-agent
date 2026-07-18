import { Router } from 'express';
import { fail, ok } from '../utils/response';
import { listAssetReferences, listAssetVersions, type VersionedAssetType } from '../assets/AssetLineageService';

const router = Router();
const assetTypes = new Set<VersionedAssetType>(['character', 'scene', 'prop', 'media']);

router.get('/:type/:assetId/references', async (req, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
  const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type;
  const assetId = Array.isArray(req.params.assetId) ? req.params.assetId[0] : req.params.assetId;
  if (!projectId || !assetTypes.has(type as VersionedAssetType)) {
    return fail(res, 'projectId and a valid asset type are required', 'VALIDATION_ERROR', 400);
  }
  ok(res, await listAssetReferences(projectId, type as VersionedAssetType, assetId));
});

router.get('/:type/:assetId/versions', async (req, res) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
  const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type;
  const assetId = Array.isArray(req.params.assetId) ? req.params.assetId[0] : req.params.assetId;
  if (!projectId || !assetTypes.has(type as VersionedAssetType)) {
    return fail(res, 'projectId and a valid asset type are required', 'VALIDATION_ERROR', 400);
  }
  ok(res, await listAssetVersions(projectId, type as VersionedAssetType, assetId));
});

export default router;
