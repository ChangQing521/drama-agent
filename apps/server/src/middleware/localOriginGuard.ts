import type { RequestHandler } from 'express';
import type { AppConfig } from '../config/AppConfig';
import { isAllowedOrigin } from '../config/AppConfig';
import { fail } from '../utils/response';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Reject browser-originated state changes that do not come from this local workspace. */
export function localOriginGuard(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    if (!MUTATING_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (isAllowedOrigin(origin, config)) return next();
    fail(res, 'This local server only accepts writes from configured local origins', 'ORIGIN_FORBIDDEN', 403);
  };
}
