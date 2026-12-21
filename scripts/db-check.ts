import { createDatabaseConnection, inTransaction } from '../src/db/client.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { migrationChecksum, migrationName } from '../src/db/migrations.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  connection = createDatabaseConnection(readDatabaseConfig());
  const { client, db } = await connection.get();
  const migration = await inTransaction(client, session => db.collection('schemaMigrations').findOne({
    migrationName, checksum: migrationChecksum, state: 'completed'
  }, { session }));
  if (!migration) throw new DatabaseError('DB_SETUP_REQUIRED', 'Run the reviewed database initialization first.');
  console.log(JSON.stringify({ status: 'ok', migration: migrationName, transactionRead: 'passed' }));
} catch (error) {
  console.error(JSON.stringify({
    code: error instanceof DatabaseError ? error.code : 'DB_CHECK_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Runtime database check failed. Check credentials, permissions and network access.'
  }));
  process.exitCode = 1;
} finally {
  await connection?.close();
}
