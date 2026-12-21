import 'server-only';
import { randomUUID } from 'node:crypto';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import type { DatabaseConnection } from '../db/client.ts';
import type { AuthConfig } from './config.ts';

export async function isAdmitted(db: DatabaseConnection['db'], userId: string, email?: string) {
  return Boolean(await db.collection('internalAccess').findOne({
    provisionedUserId: userId, enabled: true, provisioningState: 'active',
    ...(email ? { normalizedEmail: email } : {})
  }, { projection: { _id: 1 } }));
}

type Registration = { userId: string; email: string };
export function authOptions(connection: DatabaseConnection, config: AuthConfig, registration?: Registration, schemaOnly = false): BetterAuthOptions {
  return {
    appName: 'VideoCraft AI', baseURL: config.origin, secret: config.secret,
    database: mongodbAdapter(connection.db, { client: connection.client }),
    trustedOrigins: [config.origin],
    emailAndPassword: { enabled: true, disableSignUp: !registration, autoSignIn: false, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: 7 * 86400, disableSessionRefresh: true, cookieCache: { enabled: false } },
    advanced: {
      database: { generateId: ({ model }) => model === 'user' && registration ? registration.userId : randomUUID() },
      useSecureCookies: config.secure, defaultCookieAttributes: { httpOnly: true, secure: config.secure, sameSite: 'lax' },
      cookiePrefix: 'videocraft'
    },
    rateLimit: { enabled: false }, logger: { disabled: true }, telemetry: { enabled: false },
    // Schema/index changes are explicit operator migrations, never request side effects.
    plugins: schemaOnly ? [] : [{
      id: 'operator-managed-indexes',
      schema: Object.fromEntries(['user', 'session', 'account', 'verification'].map(model => [model, { fields: {}, disableMigration: true }]))
    }],
    databaseHooks: {
      user: { create: { before: async data => {
        if (!registration || data.email !== registration.email) throw new APIError('FORBIDDEN', { message: 'Registration not allowed.' });
        // The operator verified the email owner before issuing the invitation.
        return { data: { ...data, emailVerified: true } };
      } } },
      session: { create: { before: async data => {
        if (!await isAdmitted(connection.db, data.userId)) throw new APIError('UNAUTHORIZED', { message: 'Invalid credentials.' });
        return { data };
      } } }
    }
  };
}

export const createAuth = (connection: DatabaseConnection, config: AuthConfig, registration?: Registration) =>
  betterAuth(authOptions(connection, config, registration));
export type AuthEngine = ReturnType<typeof createAuth>;
