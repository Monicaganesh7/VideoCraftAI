import { createDatabaseConnection } from '../src/db/client.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { readAuthConfig } from '../src/auth/config.ts';
import { assertAuthReady, authMigrationName } from '../src/auth/setup.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  connection = createDatabaseConnection(readDatabaseConfig());
  const runtime = await connection.get();
  await assertAuthReady(runtime, readAuthConfig());
  for (const name of ['user', 'session', 'account', 'verification']) {
    await runtime.db.collection(name).findOne({}, { projection: { _id: 1 } });
  }
  console.log(JSON.stringify({ status: 'ok', migration: authMigrationName, collectionRead: 'passed' }));
} catch (error) {
  console.error(JSON.stringify({ code: error instanceof DatabaseError ? error.code : 'AUTH_CHECK_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Authentication database check failed.' }));
  process.exitCode = 1;
} finally { await connection?.close(); }
