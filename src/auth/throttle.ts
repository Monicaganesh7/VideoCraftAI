import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { MongoServerError } from 'mongodb';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import type { AuthConfig } from './config.ts';

export class AuthLimited extends Error {
  readonly retryAfter: number;
  constructor(retryAfter: number) { super('Too many attempts.'); this.retryAfter = retryAfter; }
}

export async function reserveAttempt(connection: DatabaseConnection, config: AuthConfig, action: 'sign-in' | 'sign-up', email: string, headers: Headers) {
  const now = Date.now(), duration = 15 * 60_000;
  const windowStart = new Date(Math.floor(now / duration) * duration);
  const expiresAt = new Date(windowStart.getTime() + duration);
  const candidate = config.ipHeader ? headers.get(config.ipHeader)?.split(',')[0]?.trim() : undefined;
  const ip = candidate && isIP(candidate) ? candidate : 'unresolved-client';
  const hash = (value: string) => createHmac('sha256', config.secret).update(value).digest('hex');
  const buckets = connection.db.collection<{ _id: string; count: number }>('rateLimitBuckets');
  const reservations = [['email', email, 5], ['ip', ip, 30]] as const;
  const records = reservations.map(([kind, subject, max]) => {
    const subjectHash = hash(kind + ':' + subject);
    const bucketAction = 'auth-' + action + '-' + kind;
    return { id: 'lim_' + hash(bucketAction + ':' + subjectHash + ':' + windowStart.toISOString()), subjectHash, bucketAction, max };
  });
  try {
    await inTransaction(connection.client, async session => {
      for (const { id, subjectHash, bucketAction, max } of records) {
        await buckets.updateOne({ _id: id, count: { $lt: max } }, {
          $setOnInsert: { schemaVersion: 1, createdAt: new Date(now), subjectHash, action: bucketAction, windowStart, expiresAt },
          $set: { updatedAt: new Date(now) }, $inc: { count: 1 }
        }, { upsert: true, session });
      }
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new AuthLimited(Math.max(1, Math.ceil((expiresAt.getTime() - now) / 1000)));
    throw error;
  }
  // The reservation is retained on failure or uncertain outcome; only a fully
  // successful authentication releases it.
  return async () => {
    await inTransaction(connection.client, async session => {
      for (const { id } of records) await buckets.updateOne({ _id: id, count: { $gt: 0 } }, { $inc: { count: -1 }, $set: { updatedAt: new Date() } }, { session });
    });
  };
}
