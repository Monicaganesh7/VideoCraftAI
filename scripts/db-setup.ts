import { createDatabaseConnection, inTransaction } from '../src/db/client.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { initializeDatabase, migrationName } from '../src/db/migrations.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  connection = createDatabaseConnection(readDatabaseConfig(process.env, 'migration'));
  const { client, db } = await connection.get();
  const result = await initializeDatabase(db);
  await inTransaction(client, async session => {
    if (!await db.collection('schemaMigrations').findOne({ migrationName, state: 'completed' }, { session }))
      throw new DatabaseError('DB_SETUP_FAILED', 'Migration completion checkpoint missing.');
  });
  console.log(JSON.stringify({ ...result, transactionRead: 'passed' }, null, 2));
} catch (error) {
  // Raw driver messages may contain URI credentials, server names or documents.
  console.error(JSON.stringify({
    code: error instanceof DatabaseError ? error.code : 'DB_SETUP_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Database setup failed. Check migration permissions and connection.'
  }));
  process.exitCode = 1;
} finally {
  await connection?.close();
}
