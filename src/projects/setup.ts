import 'server-only';
import { BSON, type ClientSession, type Db } from 'mongodb';
import { hash } from '../pipeline/hash.ts';
import { DatabaseError } from '../db/config.ts';
import { initializeDatabase, runMigration } from '../db/migrations.ts';
import { projectCleanupDefinitions, ideaDefinitions, narrationSampleDefinition, storyboardDefinitions, reviewDefinitions, paidStoryboardDefinition } from '../db/schema.ts';
import type { MigrationRecord } from '../db/records.ts';
import { mediaDefinitions } from '../db/schema.ts';

const migrationName = '003-project-cleanup';
const checksum = hash(BSON.EJSON.stringify(projectCleanupDefinitions, { relaxed: false }));
const ideaMigration = '004-idea-assistant';
const ideaChecksum = hash(BSON.EJSON.stringify(ideaDefinitions, { relaxed: false }));
const upgradedDefinitions = ideaDefinitions.map((definition, index) => ({ ...definition,
  ...(index < 2 ? { previousValidator: projectCleanupDefinitions[index].validator } : {}) }));
const voiceMigration = '005-voice-catalog-accent';
const voiceChecksum = hash(BSON.EJSON.stringify(narrationSampleDefinition, { relaxed: false }));
const voiceUpgrade = { ...narrationSampleDefinition, previousValidator: ideaDefinitions.find(definition => definition.name === 'voiceSamples')!.validator };
const storyboardMigration = '006-storyboard-generation';
const storyboardChecksum = hash(BSON.EJSON.stringify(storyboardDefinitions, { relaxed: false }));
const storyboardUpgrade = storyboardDefinitions.map((definition, index) => ({
  ...definition, ...(index < 2 ? { previousValidator: ideaDefinitions[index].validator } : {})
}));
const paidMigration = '007-storyboard-paid-settlement';
const paidChecksum = hash(BSON.EJSON.stringify(paidStoryboardDefinition, { relaxed: false }));

export async function setupPaidStoryboardSettlement(db: Db) {
  if (!await storyboardsReady(db)) throw new DatabaseError('STORYBOARD_SETUP_REQUIRED', 'Run storyboard migration 006 first.');
  return runMigration(db, paidMigration, paidChecksum, [paidStoryboardDefinition]);
}

export async function paidStoryboardSettlementReady(db: Db, session?: ClientSession) {
  return Boolean(await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: paidMigration, checksum: paidChecksum, state: 'completed'
  }, { session }));
}

const reviewMigration = '008-storyboard-review';
const reviewChecksum = hash(BSON.EJSON.stringify(reviewDefinitions, { relaxed: false }));

export async function reviewsReady(db: Db, session?: ClientSession) {
  return Boolean(await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: reviewMigration, checksum: reviewChecksum, state: 'completed'
  }, { session }));
}

export async function setupReviews(db: Db) {
  if (!await storyboardsReady(db)) throw new DatabaseError('STORYBOARD_SETUP_REQUIRED', 'Run storyboard migration 006 first.');
  return runMigration(db, reviewMigration, reviewChecksum, reviewDefinitions);
}

const mediaMigration = '009-private-media';
const mediaChecksum = hash(BSON.EJSON.stringify(mediaDefinitions, { relaxed: false }));
export async function mediaReady(db: Db) {
  return Boolean(await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: mediaMigration, checksum: mediaChecksum, state: 'completed'
  }));
}

export async function setupMedia(db: Db) {
  await assertIdeasReady(db);
  return runMigration(db, mediaMigration, mediaChecksum, mediaDefinitions);
}

async function verifyIdeaSchema(db: Db) {
  const media = await mediaReady(db);
  if (media) await setupMedia(db);
  const current = await db.collection<MigrationRecord>('schemaMigrations').findOne({ _id: voiceMigration, checksum: voiceChecksum, state: 'completed' });
  if (current) await runMigration(db, voiceMigration, voiceChecksum, [voiceUpgrade]);
  const hasStoryboards = await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: storyboardMigration, checksum: storyboardChecksum, state: 'completed'
  });
  const reviews = hasStoryboards && await reviewsReady(db);
  const currentPlanning = reviews ? reviewDefinitions : storyboardUpgrade;
  if (hasStoryboards) await setupStoryboards(db);
  const definitions = upgradedDefinitions.map((definition, index) =>
    media && definition.name === 'mediaGrants' ? mediaDefinitions[1] :
    hasStoryboards && index < 2 ? currentPlanning[index] : current && definition.name === 'voiceSamples' ? voiceUpgrade : definition);
  return runMigration(db, ideaMigration, ideaChecksum, definitions);
}

export async function setupProjectCleanup(db: Db) {
  await initializeDatabase(db);
  if (await db.collection<MigrationRecord>('schemaMigrations').findOne({ _id: ideaMigration, checksum: ideaChecksum, state: 'completed' }))
    return verifyIdeaSchema(db);
  return runMigration(db, migrationName, checksum, projectCleanupDefinitions);
}

export async function setupIdeas(db: Db) {
  await initializeDatabase(db);
  const cleanup = await db.collection<MigrationRecord>('schemaMigrations').findOne({ _id: migrationName, checksum, state: 'completed' });
  if (!cleanup) await runMigration(db, migrationName, checksum, projectCleanupDefinitions);
  return verifyIdeaSchema(db);
}

export async function setupVoiceCatalog(db: Db) {
  await assertIdeasReady(db);
  return runMigration(db, voiceMigration, voiceChecksum, [voiceUpgrade]);
}

export async function setupStoryboards(db: Db) {
  await assertIdeasReady(db);
  if (await reviewsReady(db)) {
    await setupReviews(db);
    return runMigration(db, storyboardMigration, storyboardChecksum, [...reviewDefinitions.slice(0, 3), ...storyboardUpgrade.slice(3)]);
  }
  return runMigration(db, storyboardMigration, storyboardChecksum, storyboardUpgrade);
}

export async function storyboardsReady(db: Db, session?: ClientSession) {
  return Boolean(await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: storyboardMigration, checksum: storyboardChecksum, state: 'completed'
  }, { session }));
}

export async function assertVoiceCatalogWritable(db: Db) {
  const checkpoint = await db.collection<MigrationRecord>('schemaMigrations').findOne({ _id: voiceMigration, checksum: voiceChecksum, state: 'completed' });
  if (!checkpoint) throw new DatabaseError('VOICE_SETUP_REQUIRED', 'Run npm.cmd run voices:setup before importing samples.');
}

export async function assertIdeasReady(db: Db, session?: ClientSession) {
  const checkpoint = await db.collection<MigrationRecord>('schemaMigrations').findOne({ _id: ideaMigration, checksum: ideaChecksum, state: 'completed' }, { session });
  if (!checkpoint) throw new DatabaseError('IDEA_SETUP_REQUIRED', 'Run the reviewed F08 migration first.');
}

export async function assertProjectCleanupReady(db: Db, session: ClientSession) {
  const checkpoint = await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: migrationName, checksum, state: 'completed'
  }, { session });
  if (!checkpoint) throw new DatabaseError('PROJECT_SETUP_REQUIRED', 'Run the reviewed project cleanup migration first.');
}
