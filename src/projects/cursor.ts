import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { opaqueId } from '../db/records.ts';
import { HttpFailure } from '../http/request.ts';
import { projectFilter, projectQuery, type ProjectFilter } from './model.ts';

const cursorLifetime = 86_400_000;
// The versioned domain binds this token to GET /api/projects and its descending tuple.
const domain = 'videocraft:GET:/api/projects:updatedAt-desc,id-desc:v1:';
const payloadSchema = z.object({
  ownerId: opaqueId, filter: projectFilter, updatedAt: z.string().datetime(), id: opaqueId,
  q: projectQuery.default(''),
  expiresAt: z.number().int().positive()
}).strict();
type PagePosition = { updatedAt: Date; id: string };
const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(domain + payload).digest('base64url');

export function encodeProjectCursor(position: PagePosition, ownerId: string, filter: ProjectFilter, secret: string, q = '') {
  const payload = Buffer.from(JSON.stringify({
    ...position, updatedAt: position.updatedAt.toISOString(), ownerId, filter, ...(q ? { q } : {}), expiresAt: Date.now() + cursorLifetime
  })).toString('base64url');
  return payload + '.' + sign(payload, secret);
}

export function decodeProjectCursor(cursor: string, ownerId: string, filter: ProjectFilter, secret: string, q = ''): PagePosition {
  try {
    if (cursor.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor)) throw new Error();
    const [payload, signature] = cursor.split('.');
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload, secret)))) throw new Error();
    const position = payloadSchema.parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
    if (position.ownerId !== ownerId || position.filter !== filter || position.q !== q || position.expiresAt <= Date.now()) throw new Error();
    return { updatedAt: new Date(position.updatedAt), id: position.id };
  } catch {
    throw new HttpFailure(400, 'INVALID_CURSOR', 'This cursor is invalid or expired. Refresh the list.');
  }
}
