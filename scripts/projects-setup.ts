import { createDatabaseConnection } from '../src/db/client.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { setupProjectCleanup } from '../src/projects/setup.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  connection = createDatabaseConnection(readDatabaseConfig(process.env, 'migration'));
  const { db } = await connection.get();
  console.log(JSON.stringify(await setupProjectCleanup(db), null, 2));
} catch (error) {
  console.error(JSON.stringify({
    code: error instanceof DatabaseError ? error.code : 'PROJECT_SETUP_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Project setup failed. Verify operator privileges and schema compatibility.'
  }));
  process.exitCode = 1;
} finally {
  await connection?.close();
}
