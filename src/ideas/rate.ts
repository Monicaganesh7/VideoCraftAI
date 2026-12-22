import 'server-only';
import { createHmac } from 'node:crypto';
import type { ClientSession, Db } from 'mongodb';
import { HttpFailure } from '../http/request.ts';

// Fixed-window reservations share the existing MongoDB buckets. Provider reservations
// are never released after acceptance, including failed or ambiguous requests.
export async function reserveIdeaRate(db: Db, session: ClientSession, secret: string, subject: string,
  action: string, maximum: number, windowMs = 60_000) {
  const at = new Date(), start = new Date(Math.floor(at.getTime() / windowMs) * windowMs);
  const expiresAt = new Date(start.getTime() + windowMs);
  const subjectHash = createHmac('sha256', secret).update(subject).digest('hex');
  const id = 'lim_' + createHmac('sha256', secret).update(`${action}:${subjectHash}:${start.toISOString()}`).digest('hex');
  const buckets = db.collection<{ _id: string; count: number }>('rateLimitBuckets');
  const current = await buckets.findOne({ _id: id }, { session });
  if (current && current.count >= maximum) throw new HttpFailure(429, 'RATE_LIMITED', 'The request limit has been reached.', {
    retryAfter: Math.max(1, Math.ceil((expiresAt.getTime() - at.getTime()) / 1000))
  });
  await buckets.updateOne({ _id: id }, { $setOnInsert: { schemaVersion: 1, createdAt: at, subjectHash, action, windowStart: start, expiresAt },
    $set: { updatedAt: at }, $inc: { count: 1 } }, { upsert: true, session });
}
