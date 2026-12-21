import 'server-only';
import { BSON, type ClientSession, type Db } from 'mongodb';
import { hash } from '../pipeline/hash.ts';
import { DatabaseError } from '../db/config.ts';
import { initializeDatabase, runMigration } from '../db/migrations.ts';
import { projectCleanupDefinitions } from '../db/schema.ts';
import type { MigrationRecord } from '../db/records.ts';

const migrationName = '003-project-cleanup';
const checksum = hash(BSON.EJSON.stringify(projectCleanupDefinitions, { relaxed: false }));

export async function setupProjectCleanup(db: Db) {
  await initializeDatabase(db);
  return runMigration(db, migrationName, checksum, projectCleanupDefinitions);
}

export async function assertProjectCleanupReady(db: Db, session: ClientSession) {
  const checkpoint = await db.collection<MigrationRecord>('schemaMigrations').findOne({
    _id: migrationName, checksum, state: 'completed'
  }, { session });
  if (!checkpoint) throw new DatabaseError('PROJECT_SETUP_REQUIRED', 'Run the reviewed project cleanup migration first.');
}
