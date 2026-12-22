import 'server-only';
import { BSON, type ClientSession, type Db } from 'mongodb';
import { hash } from '../pipeline/hash.ts';
import { DatabaseError } from '../db/config.ts';
import { initializeDatabase, runMigration } from '../db/migrations.ts';
import { projectCleanupDefinitions, ideaDefinitions, narrationSampleDefinition } from '../db/schema.ts';
import type { MigrationRecord } from '../db/records.ts';

const migrationName = '003-project-cleanup';
const checksum = hash(BSON.EJSON.stringify(projectCleanupDefinitions, { relaxed: false }));
const ideaMigration = '004-idea-assistant';
const ideaChecksum = hash(BSON.EJSON.stringify(ideaDefinitions, { relaxed: false }));
const upgradedDefinitions = ideaDefinitions.map((definition, index) => ({ ...definition,
  ...(index < 2 ? { previousValidator: projectCleanupDefinitions[index].validator } : {}) }));
const voiceMigration = '005-voice-catalog-accent';
const voiceChecksum = hash(BSON.EJSON.stringify(narrationSampleDefinition, { relaxed: false }));
const voiceUpgrade = { ...narrationSampleDefinition, previousValidator: ideaDefinitions.find(definition => definition.name === 'voiceSamples')!.validator };

async function verifyIdeaSchema(db: Db) {
  const current = await db.collection<MigrationRecord>('schemaMigrations').findOne({ _id: voiceMigration, checksum: voiceChecksum, state: 'completed' });
  if (current) await runMigration(db, voiceMigration, voiceChecksum, [voiceUpgrade]);
  const definitions = current ? upgradedDefinitions.map(definition => definition.name === 'voiceSamples' ? voiceUpgrade : definition) : upgradedDefinitions;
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
