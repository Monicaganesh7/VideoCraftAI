import 'server-only';
import { randomBytes, randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Long, type Db, type Document } from 'mongodb';
import { z } from 'zod';
import { base, validateRecord } from '../db/records.ts';
import { voicePreset } from '../contracts/input-options.ts';
import { narrationAccent, narrationLabel, type NarrationPreset } from '../contracts/narration-voices.ts';
import { digest } from '../contracts/common.ts';
import { voiceConfig, settings } from '../providers/elevenlabs.ts';
import { key, hash } from '../pipeline/hash.ts';
import { decodedAudioSeconds } from '../validation/audio.ts';
import { withRun } from '../storage/local.ts';
import { assertIdeasReady, assertVoiceCatalogWritable } from '../projects/setup.ts';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { HttpFailure } from '../http/request.ts';
import { reserveIdeaRate } from './rate.ts';
import type { VoiceCatalogItem } from './model.ts';

type Preset = NarrationPreset;
const sampleSchema = base.extend({ preset: voicePreset, voiceConfigurationHash: digest, label: z.string().max(100), accent: z.literal(narrationAccent),
  objectKey: z.string(), sha256: digest, bytes: z.instanceof(Long), contentType: z.literal('audio/mpeg'), enabled: z.boolean(), rightsConfigurationVersion: z.string().min(1).max(100) });
type Sample = z.infer<typeof sampleSchema>;
const catalogVoiceIds: Record<Preset, string> = {
  'indian-english-male': 'hT9SOhNAbuDcTvYnRDpM',
  'indian-english-female': 'RG4VuwKelg1Q811mZnNm'
};
const maxBytes = 2 * 1024 * 1024;
const root = () => path.resolve('runs');
const version = (sha: string) => 'v-' + sha.slice(0, 40);
const objectKey = (sha: string) => `catalog/voices/${version(sha)}/audio/sample.mp3`;
function configurationHash(preset: Preset, env = process.env) {
  const { voiceId, modelId } = voiceConfig(env, preset);
  if (voiceId !== catalogVoiceIds[preset]) throw Error('Voice configuration does not match the selected narrator');
  return key({ voiceId, modelId, settings });
}
async function sampleBytes(sample: Sample) {
  if (sample.objectKey !== objectKey(sample.sha256) || sample.bytes.toNumber() < 1 || sample.bytes.toNumber() > maxBytes) throw Error('Invalid sample');
  const catalog = path.join(process.cwd(), 'runs', 'catalog', 'voices');
  const sampleDirectory = path.join(catalog, version(sample.sha256));
  const audioDirectory = path.join(sampleDirectory, 'audio');
  for (const directory of [root(), path.join(process.cwd(), 'runs', 'catalog'), catalog, sampleDirectory, audioDirectory]) {
    if (!(await fs.lstat(directory)).isDirectory()) throw Error('Invalid sample directory');
  }
  const target = path.join(audioDirectory, 'sample.mp3');
  const info = await fs.lstat(target);
  if (!info.isFile() || info.size !== sample.bytes.toNumber()) throw Error('Sample unavailable');
  // The catalog is operator-managed local data, excluded from app build tracing.
  const audio = await fs.readFile(/*turbopackIgnore: true*/ target);
  if (audio.length !== info.size || hash(audio) !== sample.sha256) throw Error('Sample changed');
  return audio;
}
async function configuredSample(db: Db, preset: Preset, env = process.env) {
  try {
    const fingerprint = configurationHash(preset, env);
    const row = await db.collection<Sample>('voiceSamples').findOne({ preset, voiceConfigurationHash: fingerprint,
      label: narrationLabel(preset), accent: narrationAccent, enabled: true });
    if (!row) return null;
    const sample = validateRecord(sampleSchema, row);
    await sampleBytes(sample);
    return sample;
  } catch { return null; }
}

// Operator imports an existing auditioned, eligible and rights-approved sample.
// No TTS, automatic download, or provider request is needed for this command.
export async function registerVoiceSample(db: Db, preset: Preset, audio: Buffer, rightsConfigurationVersion: string, env = process.env) {
  await assertVoiceCatalogWritable(db);
  if (audio.length < 1 || audio.length > maxBytes || !rightsConfigurationVersion.trim() || rightsConfigurationVersion.length > 100) throw Error('Invalid sample configuration');
  decodedAudioSeconds(audio);
  const sha256 = hash(audio), voiceConfigurationHash = configurationHash(preset, env), at = new Date();
  await withRun(root(), ['catalog', 'voices', version(sha256)], store => store.write('audio/sample.mp3', audio));
  const collection = db.collection<Sample>('voiceSamples');
  const existing = await collection.findOne({ preset, voiceConfigurationHash });
  if (existing && existing.sha256 !== sha256) throw Error('Catalog sample is immutable; review a replacement configuration first.');
  const record = validateRecord(sampleSchema, { _id: existing?._id ?? 'sample_' + randomUUID(), schemaVersion: 1,
    createdAt: existing?.createdAt ?? at, updatedAt: at, preset, voiceConfigurationHash, label: narrationLabel(preset), accent: narrationAccent, objectKey: objectKey(sha256),
    sha256, bytes: Long.fromNumber(audio.length), contentType: 'audio/mpeg', enabled: true, rightsConfigurationVersion });
  await collection.replaceOne({ _id: record._id }, record, { upsert: true });
  return { preset, sampleAssetId: record._id, bytes: audio.length };
}
export async function voiceCatalog(db: Db): Promise<VoiceCatalogItem[]> {
  await assertIdeasReady(db);
  return Promise.all(voicePreset.options.map(async preset => {
    const sample = await configuredSample(db, preset);
    return { preset, label: narrationLabel(preset), accent: narrationAccent, available: Boolean(sample), sampleAssetId: sample?._id ?? null,
      unavailableReason: sample ? null : 'An approved preview is unavailable for this narrator.' };
  }));
}
export async function grantVoiceSample(connection: DatabaseConnection, ownerId: string, assetId: string, secret: string) {
  const { db, client } = connection;
  await assertIdeasReady(db);
  const row = await db.collection<Sample>('voiceSamples').findOne({ _id: assetId, enabled: true });
  const sample = row && await configuredSample(db, row.preset);
  if (!sample || sample._id !== assetId) throw new HttpFailure(404, 'NOT_FOUND', 'Voice sample unavailable.');
  const token = randomBytes(32).toString('base64url'), at = new Date(), expiresAt = new Date(at.getTime() + 600000);
  await inTransaction(client, async session => {
    await reserveIdeaRate(db, session, secret, ownerId, 'sample-grant', 30);
    await db.collection<Document & { _id: string }>('mediaGrants').insertOne({ _id: 'grant_' + randomUUID(), schemaVersion: 1, ownerId, assetId, tokenHash: hash(token),
      purpose: 'voice_sample', createdAt: at, updatedAt: at, expiresAt }, { session });
  });
  return { url: `/media/${token}`, expiresAt: expiresAt.toISOString(), contentType: 'audio/mpeg', bytes: sample.bytes.toNumber() };
}
export async function readVoiceSample(db: Db, ownerId: string, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const grant = await db.collection('mediaGrants').findOne({ ownerId, tokenHash: hash(token), purpose: 'voice_sample', expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } });
  if (!grant) return null;
  const row = await db.collection<Sample>('voiceSamples').findOne({ _id: grant.assetId, enabled: true });
  const sample = row && await configuredSample(db, row.preset);
  if (!sample || sample._id !== grant.assetId) return null;
  return sampleBytes(sample).catch(() => null);
}
