import { createDatabaseConnection } from '../src/db/client.ts';
import { readDatabaseConfig } from '../src/db/config.ts';
import { HttpFailure } from '../src/http/request.ts';
import { paidStoryboardBudget, settlePaidStoryboard } from '../src/storyboards/paid-budget.ts';

let pool: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  const [jobId, ...extra] = process.argv.slice(2);
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!jobId || !/^job_[a-z0-9-]{1,64}$/.test(jobId) || extra.length || !apiKey)
    throw new HttpFailure(400, 'SETTLEMENT_INPUT_REQUIRED', 'Provide one storyboard job ID and the configured OpenRouter key.');
  pool = createDatabaseConnection(readDatabaseConfig());
  const connection = await pool.get();
  const settlement = await settlePaidStoryboard(connection, jobId, apiKey);
  console.log(JSON.stringify({ jobId, ...settlement, ...await paidStoryboardBudget(connection.db) }));
} catch (error) {
  console.error(JSON.stringify({ code: error instanceof HttpFailure ? error.code : 'PAID_SETTLEMENT_FAILED' }));
  process.exitCode = 1;
} finally { await pool?.close(); }
