import { Response } from 'express';

export function ok(res: Response, data: unknown, status = 200): void {
  res.status(status).json(data);
}

export function created(res: Response, data: unknown): void {
  res.status(201).json(data);
}

export function fail(res: Response, error: string, code: string, status = 400): void {
  res.status(status).json({ error, code });
}
