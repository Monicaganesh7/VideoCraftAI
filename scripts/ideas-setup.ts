import { createDatabaseConnection } from '../src/db/client.ts';
import { setupMedia } from '../src/projects/setup.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { setupIdeas, setupReviews, setupPaidStoryboardSettlement, setupStoryboards, setupVoiceCatalog } from '../src/projects/setup.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  connection = createDatabaseConnection(readDatabaseConfig(process.env, 'migration'));
  const setup = process.argv.includes('--media') ? setupMedia : process.argv.includes('--reviews') ? setupReviews : process.argv.includes('--paid-settlement') ? setupPaidStoryboardSettlement
    : process.argv.includes('--storyboards') ? setupStoryboards : process.argv.includes('--voices') ? setupVoiceCatalog : setupIdeas;
  console.log(JSON.stringify(await setup((await connection.get()).db), null, 2));
} catch (error) {
  console.error(JSON.stringify({ code: error instanceof DatabaseError ? error.code : 'IDEA_SETUP_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Project feature setup failed. Verify operator privileges.' }));
  process.exitCode = 1;
} finally { await connection?.close(); }
