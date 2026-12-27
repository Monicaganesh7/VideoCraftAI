import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import { type Db, type Document } from 'mongodb';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { hash } from '../pipeline/hash.ts';
import { mediaReady } from '../projects/setup.ts';
import { HttpFailure } from '../http/request.ts';
import { reserveIdeaRate } from '../ideas/rate.ts';
import { permittedAsset } from './assets.ts';

const unavailable = () => new HttpFailure(404, 'NOT_FOUND', 'Media unavailable.');
export async function grantAsset(connection: DatabaseConnection, ownerId: string, assetId: string, purpose: 'preview' | 'download', secret: string) {
  const { db, client } = connection;
  if (!await mediaReady(db)) throw unavailable();
  const token = randomBytes(32).toString('base64url');
  return inTransaction(client, async session => {
    const asset = await permittedAsset(db, ownerId, assetId, purpose, session);
    if (!asset) throw unavailable();
    await reserveIdeaRate(db, session, secret, ownerId, 'media-grant', 30);
    const at = new Date(), expiresAt = new Date(at.getTime() + 600000);
    await db.collection<Document & { _id: string }>('mediaGrants').insertOne({
      _id: 'grant_' + randomUUID(), schemaVersion: 1, ownerId, assetId, projectId: asset.projectId, tokenHash: hash(token),
      purpose, createdAt: at, updatedAt: at, expiresAt
    }, { session });
    return { url: '/media/' + token, expiresAt: expiresAt.toISOString(), contentType: asset.contentType, bytes: asset.bytes };
  });
}

export async function authorizeAsset(db: Db, ownerId: string, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !await mediaReady(db)) return null;
  const grant = await db.collection('mediaGrants').findOne({ ownerId, tokenHash: hash(token),
    purpose: { $in: ['preview','download'] }, expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } });
  if (!grant) return null;
  const asset = await permittedAsset(db, ownerId, grant.assetId, grant.purpose);
  return asset?.projectId === grant.projectId ? asset : null;
}
