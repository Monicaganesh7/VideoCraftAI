import * as fs from 'node:fs/promises';
import { voicePreset } from '../src/contracts/input-options.ts';
import { createDatabaseConnection } from '../src/db/client.ts';
import { readDatabaseConfig } from '../src/db/config.ts';
import { registerVoiceSample } from '../src/ideas/voices.ts';

let pool: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  const [preset, file, rightsVersion, ...flags] = process.argv.slice(2);
  if (!file || !rightsVersion || !flags.includes('--eligible') || !flags.includes('--rights-approved') || !flags.includes('--elevenlabs-sample')) throw Error();
  const checked = voicePreset.parse(preset);
  const info = await fs.stat(file);
  if (!info.isFile() || info.size > 2 * 1024 * 1024) throw Error();
  pool = createDatabaseConnection(readDatabaseConfig(process.env, 'migration'));
  console.log(JSON.stringify(await registerVoiceSample((await pool.get()).db, checked, await fs.readFile(file), rightsVersion), null, 2));
} catch {
  console.error('Voice sample import failed. Run voices:setup first and supply an eligible preset, a reviewed ElevenLabs MP3, a rights version and --eligible --rights-approved --elevenlabs-sample.');
  process.exitCode = 1;
} finally { await pool?.close(); }
