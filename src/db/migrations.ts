import 'server-only';
import { randomUUID } from 'node:crypto';
import { BSON, Long, MongoServerError, type Db, type IndexDescription } from 'mongodb';
import { hash, canonical } from '../pipeline/hash.ts';
import { DatabaseError } from './config.ts';
import { foundationDefinitions, migrationDefinition, type CollectionDefinition } from './schema.ts';
import type { MigrationRecord } from './records.ts';

export const migrationName = '001-foundation';
export const migrationChecksum = hash(BSON.EJSON.stringify([migrationDefinition, ...foundationDefinitions], { relaxed: false }));
const same = (a: unknown, b: unknown) => canonical(BSON.EJSON.serialize(a)) === canonical(BSON.EJSON.serialize(b));
const leaseMs = 300_000;

type MigrationCollection = { name: string; validator?: CollectionDefinition["validator"]; indexes: IndexDescription[];
  replacedIndex?: IndexDescription; previousValidator?: CollectionDefinition['validator'] };
async function ensureCollection(db: Db, definition: MigrationCollection, create: boolean) {
  const { name, validator, indexes } = definition;
  if (create) {
    try {
      await db.createCollection(name, validator ? { validator, validationLevel: 'strict', validationAction: 'error' } : {});
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 48) throw error;
    }
  }
  let current = await db.listCollections({ name }, { nameOnly: false }).next();
  if (create && definition.previousValidator && current?.options?.validationLevel === 'strict' &&
      current.options.validationAction === 'error' && same(current.options.validator, definition.previousValidator)) {
    await db.command({ collMod: name, validator, validationLevel: 'strict', validationAction: 'error' });
    current = await db.listCollections({ name }, { nameOnly: false }).next();
  }
  if (!current || (validator ? (current.options?.validationLevel !== 'strict' || current.options?.validationAction !== 'error' ||
      !same(current.options.validator ?? null, validator)) : Boolean(Object.keys(current.options?.validator ?? {}).length)))
    throw new DatabaseError('DB_SCHEMA_DRIFT', 'Collection validator differs for ' + name + '. Review an explicit migration.');
  const collection = db.collection(name);
  if (create) {
    // MongoDB checks existing duplicates when building a unique index. Never
    // delete or modify user records to make an index build succeed.
    await collection.createIndexes(indexes);
  }
  const installed = await collection.indexes();
  for (const expected of indexes) {
    const actual = installed.find(i => i.name === expected.name);
    if (!actual || JSON.stringify(actual.key) !== JSON.stringify(expected.key) ||
        Boolean(actual.unique) !== Boolean(expected.unique) ||
        Boolean(actual.sparse) !== Boolean(expected.sparse) ||
        Boolean(actual.hidden) !== Boolean(expected.hidden) ||
        actual.expireAfterSeconds !== expected.expireAfterSeconds ||
        !same(actual.collation ?? null, expected.collation ?? null) ||
        !same(actual.partialFilterExpression ?? null, expected.partialFilterExpression ?? null))
      throw new DatabaseError('DB_INDEX_DRIFT', 'Index differs for ' + name + '/' + expected.name + '. Review an explicit migration.');
  }
  // Retire the old unique index only after verifying its replacement.
  const old = definition.replacedIndex;
  if (old) {
    const actual = installed.find(i => i.name === old.name);
    if (actual) {
      if (!create || !actual.unique || !same(actual.key, old.key) || actual.partialFilterExpression)
        throw new DatabaseError('DB_INDEX_DRIFT', 'Unexpected legacy index.');
      await collection.dropIndex(old.name!);
    }
  }
}

export function initializeDatabase(db: Db) {
  return runMigration(db, migrationName, migrationChecksum, foundationDefinitions);
}

export async function runMigration(db: Db, migrationName: string, migrationChecksum: string, definitions: MigrationCollection[]) {
  const topology = await db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid')
    throw new DatabaseError('DB_REPLICA_SET_REQUIRED', 'Use a transaction-capable replica set or sharded MongoDB deployment.');
  await ensureCollection(db, migrationDefinition, true);
  const migrations = db.collection<MigrationRecord>('schemaMigrations');
  const startedAt = new Date();
  try {
    await migrations.updateOne({ _id: migrationName }, { $setOnInsert: {
      migrationName, checksum: migrationChecksum, state: 'failed', schemaVersion: 1,
      createdAt: startedAt, updatedAt: startedAt
    } }, { upsert: true });
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
  }
  const previous = await migrations.findOne({ _id: migrationName });
  if (previous?.checksum !== migrationChecksum)
    throw new DatabaseError('DB_MIGRATION_CHANGED', 'Migration checksum differs. Add a new reviewed migration.');
  if (previous.state === 'completed') {
    for (const definition of definitions) await ensureCollection(db, definition, false);
    return { migration: migrationName, state: 'verified', collections: [migrationDefinition, ...definitions].map(d => d.name) };
  }
  const holder = randomUUID();
  const claimed = await migrations.findOneAndUpdate({
    _id: migrationName, checksum: migrationChecksum, state: { $ne: 'completed' },
    $or: [{ lease: { $exists: false } }, { 'lease.until': { $lte: startedAt } }]
  }, {
    $set: { state: 'running', updatedAt: startedAt, 'lease.holder': holder, 'lease.until': new Date(Date.now() + leaseMs) },
    $inc: { 'lease.fence': Long.ONE }, $unset: { errorCode: '' }
  }, { returnDocument: 'after' });
  if (!claimed?.lease) throw new DatabaseError('DB_SETUP_BUSY', 'Another migration is active. Retry after it finishes or the lease expires.');
  const owned = { _id: migrationName, 'lease.holder': holder, 'lease.fence': claimed.lease.fence };
  const active = () => ({ ...owned, 'lease.until': { $gt: new Date() } });
  async function renew() {
    const result = await migrations.updateOne(active(), { $set: { 'lease.until': new Date(Date.now() + leaseMs), updatedAt: new Date() } });
    if (!result.matchedCount) throw new DatabaseError('DB_SETUP_LEASE_LOST', 'Migration lease expired or was replaced.');
  }
  try {
    // Recheck every definition on resume; checkpoint records progress but
    // is never used to skip a schema or index integrity check.
    for (const definition of definitions) {
      await renew();
      await ensureCollection(db, definition, true);
      const result = await migrations.updateOne(active(), { $set: { checkpoint: { collection: definition.name }, updatedAt: new Date() } });
      if (!result.matchedCount) throw new DatabaseError('DB_SETUP_LEASE_LOST', 'Migration lease expired or was replaced.');
    }
    const result = await migrations.updateOne(active(), { $set: { state: 'completed', 'lease.until': new Date(0), updatedAt: new Date() } });
    if (!result.matchedCount) throw new DatabaseError('DB_SETUP_LEASE_LOST', 'Migration lease expired or was replaced.');
    return { migration: migrationName, state: 'completed', collections: [migrationDefinition, ...definitions].map(d => d.name) };
  } catch (error) {
    await migrations.updateOne(active(), {
      $set: { state: 'failed', 'lease.until': new Date(0), updatedAt: new Date(),
        errorCode: error instanceof DatabaseError ? error.code : 'DB_SETUP_FAILED' }
    }).catch(() => undefined);
    if (error instanceof DatabaseError) throw error;
    throw new DatabaseError('DB_SETUP_FAILED', 'Database setup failed; verify privileges, duplicate records and server compatibility.');
  }
}
