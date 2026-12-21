import 'server-only';
import { getSchema } from 'better-auth/db';
import { BSON, type IndexDescription } from 'mongodb';
import { hash } from '../pipeline/hash.ts';
import { initializeDatabase, migrationName, migrationChecksum, runMigration } from '../db/migrations.ts';
import { DatabaseError } from '../db/config.ts';
import type { DatabaseConnection } from '../db/client.ts';
import { authOptions } from './engine.ts';
import type { AuthConfig } from './config.ts';

export const authMigrationName = '002-auth';
function definitions(connection: DatabaseConnection, config: AuthConfig) {
  const schema = getSchema(authOptions(connection, config, undefined, true));
  return Object.entries(schema).map(([name, model]) => {
    const indexes: IndexDescription[] = [];
    for (const [field, attributes] of Object.entries(model.fields)) {
      if (field !== 'id' && (attributes.unique || attributes.index)) indexes.push({
        key: { [field]: 1 }, name: name + '_' + field + (attributes.unique ? '_uidx' : '_idx'),
        ...(attributes.unique ? { unique: true } : {})
      });
    }
    for (const index of model.indexes ?? []) {
      const key = Object.fromEntries(index.columns.map(column => [column === 'id' ? '_id' : column, 1 as const]));
      if (!indexes.some(existing => JSON.stringify(existing.key) === JSON.stringify(key) && Boolean(existing.unique) === Boolean(index.unique)))
        indexes.push({ name: index.name, key, ...(index.unique ? { unique: true } : {}) });
    }
    return { name, indexes };
  });
}

function migration(connection: DatabaseConnection, config: AuthConfig) {
  const collections = definitions(connection, config);
  return { collections, checksum: hash(BSON.EJSON.stringify({ betterAuthVersion: '1.7.31', collections }, { relaxed: false })) };
}

export async function setupAuth(connection: DatabaseConnection, config: AuthConfig) {
  await initializeDatabase(connection.db);
  const { collections, checksum } = migration(connection, config);
  return runMigration(connection.db, authMigrationName, checksum, collections);
}

export async function assertAuthReady(connection: DatabaseConnection, config: AuthConfig) {
  const { checksum } = migration(connection, config);
  const checkpoints = connection.db.collection<{ _id: string }>('schemaMigrations');
  if (!await checkpoints.findOne({ _id: migrationName, checksum: migrationChecksum, state: 'completed' }) ||
      !await checkpoints.findOne({ _id: authMigrationName, checksum, state: 'completed' }))
    throw new DatabaseError('AUTH_SETUP_REQUIRED', 'Run the reviewed authentication migration first.');
}
