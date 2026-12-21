import 'server-only';
import { MongoClient, type ClientSession, type Db } from 'mongodb';
import { DatabaseError, readDatabaseConfig, type DatabaseConfig } from './config.ts';

export type DatabaseConnection = { client: MongoClient; db: Db };

export function createDatabaseConnection(config: DatabaseConfig) {
  let pending: Promise<MongoClient> | undefined;
  return {
    async get(): Promise<DatabaseConnection> {
      if (!pending) {
        pending = Promise.resolve().then(async () => {
          let candidate: MongoClient | undefined;
          try {
            candidate = new MongoClient(config.uri, {
              appName: 'videocraft-ai', maxPoolSize: 10, minPoolSize: 0,
              maxIdleTimeMS: 60_000, serverSelectionTimeoutMS: 5_000,
              connectTimeoutMS: 5_000, waitQueueTimeoutMS: 5_000, promoteLongs: false
            });
            await candidate.connect();
            return candidate;
          } catch {
            await candidate?.close().catch(() => undefined);
            pending = undefined;
            throw new DatabaseError('DB_UNAVAILABLE', 'Database connection failed. Check network access and server-only configuration.');
          }
        });
      }
      const client = await pending;
      return { client, db: client.db(config.database) };
    },
    async close() {
      const current = pending;
      if (!current) return;
      const client = await current.catch(() => undefined);
      await client?.close();
      if (pending === current) pending = undefined;
    }
  };
}

const shared = globalThis as typeof globalThis & {
  videocraftDatabase?: ReturnType<typeof createDatabaseConnection>;
};
// Lazy initialization keeps builds and public pages independent of credentials.
export function getDatabase() {
  shared.videocraftDatabase ??= createDatabaseConnection(readDatabaseConfig());
  return shared.videocraftDatabase.get();
}

export async function inTransaction<T>(client: MongoClient, work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = client.startSession();
  try {
    return await session.withTransaction(() => work(session), {
      readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' },
      maxCommitTimeMS: 10_000
    });
  } finally {
    await session.endSession();
  }
}
