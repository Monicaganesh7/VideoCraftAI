import 'server-only';
import { DatabaseError } from '../db/config.ts';

export type AuthConfig = { secret: string; origin: string; secure: boolean; ipHeader?: string };

export function readAuthConfig(env = process.env): AuthConfig {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new DatabaseError('AUTH_CONFIG_MISSING', 'Set a random BETTER_AUTH_SECRET of at least 32 characters.');
  let url: URL;
  try { url = new URL(env.BETTER_AUTH_URL ?? ''); }
  catch { throw new DatabaseError('AUTH_CONFIG_INVALID', 'Set BETTER_AUTH_URL to the exact application origin.'); }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && env.NODE_ENV !== 'production')))
    throw new DatabaseError('AUTH_CONFIG_INVALID', 'Authentication requires HTTPS outside local development.');
  const ipHeader = env.AUTH_CLIENT_IP_HEADER?.trim().toLowerCase() || undefined;
  if (ipHeader && !['x-vercel-forwarded-for', 'x-real-ip'].includes(ipHeader))
    throw new DatabaseError('AUTH_CONFIG_INVALID', 'Only configure an IP header overwritten by a trusted reverse proxy.');
  return { secret, origin: url.origin, secure: url.protocol === 'https:', ipHeader };
}
