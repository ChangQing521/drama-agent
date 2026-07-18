import { Request, Response, NextFunction } from 'express';
import { ZodType } from 'zod';
import { fail } from '../utils/response';

export function validate(schema: ZodType) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const message = result.error.issues.map((i) => i.message).join('; ');
      fail(res, message, 'VALIDATION_ERROR');
      return;
    }
    req.body = result.data;
    next();
  };
}
