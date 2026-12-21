import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthFailure, readSession } from '../../src/auth/http';
import { signInLocation, type AccessReason } from '../../src/auth/navigation';
import { authDependencies } from '../../src/auth/runtime';

export const pageSession = cache(async () => {
  const cookie = (await headers()).get('cookie');
  if (!cookie) return {};
  try {
    return { session: await readSession(await authDependencies(), new Headers({ cookie })) };
  } catch (error) {
    let reason: AccessReason = 'unavailable';
    if (error instanceof AuthFailure && error.status === 401) reason = 'expired';
    if (error instanceof AuthFailure && error.status === 403) reason = 'disabled';
    return { reason };
  }
});

export async function requirePageSession(destination: string) {
  const { session, reason } = await pageSession();
  if (!session) redirect(signInLocation(destination, reason));
  return session;
}

export async function continueAuthenticated(destination: string) {
  if ((await pageSession()).session) redirect(destination);
}
