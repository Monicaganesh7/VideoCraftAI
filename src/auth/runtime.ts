import 'server-only';
import { getDatabase } from '../db/client.ts';
import { readAuthConfig } from './config.ts';
import { createAuth, isAdmitted } from './engine.ts';
import { handleSession, readSession, AuthFailure, type AuthDependencies, type SessionAction } from './http.ts';
import { assertAuthReady } from './setup.ts';

let pending: Promise<AuthDependencies> | undefined;
export function authDependencies() {
  pending ??= (async () => {
    const config = readAuthConfig();
    const connection = await getDatabase();
    await assertAuthReady(connection, config);
    return { connection, config, auth: createAuth(connection, config) };
  })().catch(error => { pending = undefined; throw error; });
  return pending;
}

export function sessionRoute(request: Request, action: SessionAction) {
  return handleSession(request, action, authDependencies);
}

// Future private route handlers derive owner exclusively from this server
// session; background workers recheck the owner from their persisted record.
export async function requireOwner(headers: Headers) {
  return (await readSession(await authDependencies(), headers)).workspaceId;
}
export async function requireAdmittedOwner(ownerId: string) {
  if (!await isAdmitted((await authDependencies()).connection.db, ownerId))
    throw new AuthFailure(403, 'ACCESS_DISABLED', 'Account access is unavailable.');
}
