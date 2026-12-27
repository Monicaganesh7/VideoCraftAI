import 'server-only';
import { Long, type ClientSession, type Db } from 'mongodb';
import { z } from 'zod';
import { base, opaqueId, validateRecord } from '../db/records.ts';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { digest } from '../contracts/common.ts';
import { hash } from '../pipeline/hash.ts';
import { mediaReady } from '../projects/setup.ts';
import { maxBytes, verifyBytes, type PrivateStore } from './r2.ts';

const formats = {
  audio: ['audio/mpeg', 'mp3'], thumbnail: ['image/png', 'png'], video: ['video/mp4', 'mp4'],
  alignment: ['application/json', 'json'], timeline: ['application/json', 'json'], captions: ['application/json', 'json'],
  preview: ['application/json', 'json'], qa: ['application/json', 'json'], provider_response: ['application/json', 'json']
};
const input = z.object({
  _id: opaqueId.refine(value => !value.startsWith('sample_')), ownerId: opaqueId, projectId: opaqueId, versionId: opaqueId, originJobId: opaqueId,
  originAttemptId: opaqueId, originVideoId: opaqueId.optional(), kind: z.enum(['audio','alignment','timeline','captions','thumbnail','preview','video','qa','provider_response']),
  producerFingerprint: digest, metadata: z.object({ rightsConfigurationVersion: z.string().trim().min(1).max(100).optional() }).strict()
}).strict();
const schema = base.extend(input.shape).extend({
  objectKey: z.string(), contentType: z.string(), bytes: z.instanceof(Long), sha256: digest,
  state: z.enum(['staging','ready','deleting','deleted']), readyAt: z.date().optional()
});
type Asset = z.infer<typeof schema>;
function objectKey(asset: z.infer<typeof input>) {
  return `owners/${asset.ownerId}/projects/${asset.projectId}/versions/${asset.versionId}/attempts/${asset.originAttemptId}/${asset._id}.${formats[asset.kind][1]}`;
}
export function reference(asset: Asset) {
  const bytes = asset.bytes.toNumber();
  if (asset.objectKey !== objectKey(asset) || asset.contentType !== formats[asset.kind][0] || bytes < 1 || bytes > maxBytes)
    throw Error('Invalid asset');
  return { objectKey: asset.objectKey, contentType: asset.contentType, bytes, sha256: asset.sha256 };
}

export async function liveProject(db: Db, ownerId: string, projectId: string, session?: ClientSession) {
  const active = await db.collection('internalAccess').findOne({ enabled: true, provisioningState: 'active', provisionedUserId: ownerId }, { session });
  return active && await db.collection<{ _id: string }>('projects').findOne({ _id: projectId, ownerId, deletedAt: null }, { session });
}

// Lifetime ceilings for this deployment. Uncertain effects keep their
// reservations. Only an operator can reconcile account usage and reset them.
export async function reserveMedia(db: Db, bytes: number, session?: ClientSession) {
  const at = new Date();
  const writes = bytes > 0 ? 1 : 0;
  const reads = 1 - writes;
  await db.collection<{ _id: string }>('mediaUsage').updateOne({
    _id: 'private', bytes: { $lte: 1024 ** 3 - bytes }, writes: { $lte: 10000 - writes }, reads: { $lte: 100000 - reads }
  }, {
    $setOnInsert: { schemaVersion: 1, createdAt: at }, $set: { updatedAt: at }, $inc: { bytes, writes, reads }
  }, { upsert: true, session });
}

async function fenceProject(db: Db, ownerId: string, projectId: string, session: ClientSession) {
  if (!await liveProject(db, ownerId, projectId, session)) throw Error('Project unavailable');
  await db.collection<{ _id: string }>('projects').updateOne({ _id: projectId, ownerId, deletedAt: null },
    { $inc: { contentRevision: Long.ONE } }, { session });
}

// Persist the exact attempt manifest before any external write. An ambiguous
// PUT stays staging and can only be recovered through a verified read.
export async function uploadAsset(connection: DatabaseConnection, store: PrivateStore, manifest: z.input<typeof input>, data: Buffer) {
  const fields = input.parse(manifest);
  const at = new Date();
  const asset = validateRecord(schema, { ...fields, schemaVersion: 1, createdAt: at, updatedAt: at,
    state: 'staging', objectKey: objectKey(fields), contentType: formats[fields.kind][0],
    bytes: Long.fromNumber(data.length), sha256: hash(data) });
  const ref = reference(asset);
  verifyBytes(ref, data);
  const { db, client } = connection;
  if (!await mediaReady(db)) throw Error('Media setup required');
  await inTransaction(client, async session => {
    await fenceProject(db, fields.ownerId, fields.projectId, session);
    await reserveMedia(db, ref.bytes, session);
    await db.collection<Asset>('assets').insertOne(asset, { session });
  });
  await store.put(ref, data);
  return recoverAsset(connection, store, fields);
}

export async function recoverAsset(connection: DatabaseConnection, store: PrivateStore, manifest: z.input<typeof input>) {
  const fields = input.parse(manifest);
  const { db, client } = connection;
  const assets = db.collection<Asset>('assets');
  const asset = validateRecord(schema, await assets.findOne({ ...fields, state: 'staging' }));
  const ref = reference(asset);
  if (!await liveProject(db, fields.ownerId, fields.projectId)) throw Error('Project unavailable');
  await reserveMedia(db, 0);
  verifyBytes(ref, await store.read(ref));
  return inTransaction(client, async session => {
    await fenceProject(db, fields.ownerId, fields.projectId, session);
    const at = new Date();
    const ready = await assets.findOneAndUpdate(asset, { $set: { state: 'ready', readyAt: at, updatedAt: at } },
      { session, returnDocument: 'after' });
    if (!ready) throw Error('Asset changed');
    return ready;
  });
}

export async function permittedAsset(db: Db, ownerId: string, assetId: string, purpose: string, session?: ClientSession) {
  const row = await db.collection<Asset>('assets').findOne({ _id: assetId, ownerId, state: 'ready' }, { session });
  if (!row) return null;
  const asset = validateRecord(schema, row);
  if (!asset.readyAt || !asset.metadata.rightsConfigurationVersion ||
      !await liveProject(db, ownerId, asset.projectId, session)) return null;
  if (asset.kind === 'video') {
    if (!asset.originVideoId || !await db.collection<{ _id: string }>('videos').findOne({
      _id: asset.originVideoId, ownerId, projectId: asset.projectId, state: { $in: ['ready_for_review','approved'] },
      outputAssetId: asset._id, outputHash: asset.sha256, renderSpecHash: { $regex: '^[a-f0-9]{64}$' }, 'qa.passed': true
    }, { session })) return null;
  } else if (purpose !== 'preview' || !['audio','thumbnail'].includes(asset.kind)) return null;
  return { ...reference(asset), projectId: asset.projectId, disposition: purpose === 'download' ? 'attachment' : 'inline' };
}
