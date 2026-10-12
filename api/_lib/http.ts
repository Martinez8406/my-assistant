import type { VercelRequest } from '../types';

export function queryParam(req: VercelRequest, key: string): string {
  const value = req.query?.[key];
  if (Array.isArray(value)) return String(value[0] || '');
  return String(value || '');
}

export function readBody(req: VercelRequest): Record<string, unknown> {
  const body = req.body;
  if (body && typeof body === 'object') return body as Record<string, unknown>;
  if (typeof body === 'string' && body.trim()) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

export function sendError(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}
