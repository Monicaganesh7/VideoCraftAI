import { createDatabaseConnection } from '../src/db/client.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { readAuthConfig } from '../src/auth/config.ts';
import { setupAuth } from '../src/auth/setup.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  const config = readAuthConfig();
  connection = createDatabaseConnection(readDatabaseConfig(process.env, 'migration'));
  const result = await setupAuth(await connection.get(), config);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(JSON.stringify({ code: error instanceof DatabaseError ? error.code : 'AUTH_SETUP_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Authentication setup failed. Verify operator privileges and schema compatibility.' }));
  process.exitCode = 1;
} finally { await connection?.close(); }
