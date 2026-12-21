import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDatabaseConnection } from '../src/db/client.ts';
import { DatabaseError, readDatabaseConfig } from '../src/db/config.ts';
import { readAuthConfig } from '../src/auth/config.ts';
import { assertAuthReady } from '../src/auth/setup.ts';
import { disableAccess, issueInvitation, newInvitation, reconcileRegistration } from '../src/auth/admission.ts';

let connection: ReturnType<typeof createDatabaseConnection> | undefined;
try {
  const [action, ...args] = process.argv.slice(2);
  const { values } = parseArgs({ args, options: {
    email: { type: 'string' }, verified: { type: 'boolean' }, 'confirmed-stopped': { type: 'boolean' }
  } });
  if (!values.email || !['invite', 'disable', 'reconcile-activate', 'reconcile-release'].includes(action))
    throw new DatabaseError('INVALID_COMMAND', 'Choose invite, disable, reconcile-activate or reconcile-release and specify --email.');
  if (action === 'invite' && !values.verified)
    throw new DatabaseError('VERIFICATION_REQUIRED', 'Verify ownership of the email out of band before using --verified.');
  if (action.startsWith('reconcile-') && (!values['confirmed-stopped'] || !values.verified))
    throw new DatabaseError('VERIFICATION_REQUIRED', 'Verify the account owner and confirm the original registration process stopped.');
  connection = createDatabaseConnection(readDatabaseConfig());
  const db = await connection.get();
  await assertAuthReady(db, readAuthConfig());
  if (action === 'invite') {
    const invitation = newInvitation();
    const expiresAt = new Date(Date.now() + 24 * 3600_000);
    await issueInvitation(db, values.email, invitation, expiresAt);
    // Keep the only plaintext copy in an explicitly ignored, exclusive local
    // delivery file. The operator sends it through the verified channel.
    await mkdir('private', { recursive: true });
    if (!(await lstat('private')).isDirectory()) throw new DatabaseError('INVITATION_DELIVERY_FAILED', 'Use a local private directory.');
    const file = path.join('private', 'invitation-' + randomUUID() + '.txt');
    await writeFile(file, invitation + '\n', { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ status: 'issued', deliveryFile: file, expiresAt: expiresAt.toISOString() }));
  } else {
    if (action === 'disable') await disableAccess(db, values.email);
    else await reconcileRegistration(db, values.email, action === 'reconcile-activate' ? 'activate' : 'release');
    console.log(JSON.stringify({ status: 'ok', action }));
  }
} catch (error) {
  console.error(JSON.stringify({ code: error instanceof DatabaseError ? error.code : 'AUTH_OPERATOR_FAILED',
    message: error instanceof DatabaseError ? error.message : 'Operator action failed. Check the configuration and review any existing claim.' }));
  process.exitCode = 1;
} finally { await connection?.close(); }
