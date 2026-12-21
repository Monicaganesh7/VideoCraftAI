import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DatabaseError } from '../db/config.ts';
import { normalizedEmail } from '../db/records.ts';
import type { DatabaseConnection } from '../db/client.ts';
import { createAuth, isAdmitted, type AuthEngine } from './engine.ts';
import type { AuthConfig } from './config.ts';
import { activateRegistration, claimInvitation } from './admission.ts';
import { AuthLimited, reserveAttempt } from './throttle.ts';

export type SessionAction = 'sign-up' | 'sign-in' | 'session' | 'sign-out';
export type AuthDependencies = { connection: DatabaseConnection; auth: AuthEngine; config: AuthConfig };
export class AuthFailure extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
const invalid = () => new AuthFailure(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
const registrationDenied = () => new AuthFailure(403, 'REGISTRATION_NOT_ALLOWED', 'Registration is not available for these details.');
const unavailable = () => new AuthFailure(503, 'SERVICE_UNAVAILABLE', 'Authentication is temporarily unavailable.');
const email = z.string().transform(value => value.trim().toLowerCase()).pipe(normalizedEmail);
const password = z.string().min(1).max(128);
const signInSchema = z.object({ email, password }).strict();
const signUpSchema = z.object({
  email, password: password.refine(value => [...value].length >= 12),
  name: z.string().trim().refine(value => [...value].length >= 1 && [...value].length <= 100),
  invitation: z.string().min(1).max(128)
}).strict();
const maxBody = 256 * 1024;

async function jsonBody(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new AuthFailure(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json.');
  const declared = Number(request.headers.get('content-length'));
  if (declared > maxBody) throw new AuthFailure(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new AuthFailure(400, 'MALFORMED_JSON', 'Provide a JSON object.');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBody) {
        await reader.cancel();
        throw new AuthFailure(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch (error) {
    if (error instanceof AuthFailure) throw error;
    throw new AuthFailure(400, 'MALFORMED_JSON', 'Invalid JSON body.');
  } finally { reader.releaseLock(); }
}

function libraryHeaders(request: Request, cookie = request.headers.get('cookie')) {
  const headers = new Headers();
  const origin = request.headers.get('origin');
  if (origin) headers.set('origin', origin);
  if (cookie) headers.set('cookie', cookie);
  return headers;
}

export async function readSession(dependencies: AuthDependencies, headers: Headers) {
  const cookie = headers.get('cookie');
  if (!cookie) throw new AuthFailure(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  const session = await dependencies.auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session || new Date(session.session.expiresAt).getTime() <= Date.now())
    throw new AuthFailure(401, 'SESSION_EXPIRED', 'Sign in again to continue.');
  if (!await isAdmitted(dependencies.connection.db, session.user.id, session.user.email))
    throw new AuthFailure(403, 'ACCESS_DISABLED', 'Account access is unavailable.');
  return {
    user: { id: session.user.id, email: session.user.email, name: session.user.name },
    expiresAt: new Date(session.session.expiresAt).toISOString(), workspaceId: session.user.id,
    capabilities: { planning: false, preparation: false, rendering: false, instagramPublishing: false }
  };
}

async function signIn(dependencies: AuthDependencies, request: Request, body: z.infer<typeof signInSchema>) {
  const response = await dependencies.auth.api.signInEmail({ body, headers: libraryHeaders(request, null), asResponse: true });
  if (!response.ok) {
    if (response.status >= 500) throw unavailable();
    throw invalid();
  }
  const cookies = response.headers.getSetCookie();
  const cookie = cookies.map(value => value.split(';')[0]).join('; ');
  if (!cookie) throw unavailable();
  try {
    const data = await readSession(dependencies, new Headers({ cookie }));
    return { data, cookies };
  } catch {
    await dependencies.auth.api.signOut({ headers: new Headers({ cookie }), asResponse: true }).catch(() => undefined);
    throw invalid();
  }
}

export async function handleSession(request: Request, action: SessionAction, load: () => Promise<AuthDependencies>) {
  const requestId = 'req_' + randomUUID();
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Request-Id': requestId });
  const errorResponse = (failure: AuthFailure) => Response.json({
    error: { code: failure.code, message: failure.message, requestId, retryable: failure.status === 503 || failure.status === 429 }
  }, { status: failure.status, headers });
  const success = (data: unknown, status = 200, cookies: string[] = []) => {
    for (const value of cookies) headers.append('Set-Cookie', value);
    return Response.json({ data, meta: { requestId } }, { status, headers });
  };
  try {
    const expectedMethod = action === 'session' ? 'GET' : 'POST';
    if (request.method !== expectedMethod) throw new AuthFailure(400, 'INVALID_QUERY', 'Invalid request method.');
    const dependencies = await load();
    if (action === 'session') return success(await readSession(dependencies, request.headers));
    if (request.headers.get('origin') !== dependencies.config.origin)
      throw new AuthFailure(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.');
    const raw = await jsonBody(request);
    if (action === 'sign-out') {
      z.object({}).strict().parse(raw);
      const signed = await dependencies.auth.api.signOut({ headers: libraryHeaders(request), asResponse: true });
      for (const value of signed.headers.getSetCookie()) headers.append('Set-Cookie', value);
      if (!signed.ok) throw unavailable();
      // Better Auth deletes the stored session and clears the cookie even when expired.
      // Confirm any presented session is gone before reporting success.
      const cookie = request.headers.get('cookie');
      if (cookie && await dependencies.auth.api.getSession({ headers: new Headers({ cookie }) })) throw unavailable();
      return new Response(null, { status: 204, headers });
    }
    if (action === 'sign-in') {
      const body = signInSchema.parse(raw);
      const release = await reserveAttempt(dependencies.connection, dependencies.config, action, body.email, request.headers);
      const result = await signIn(dependencies, request, body);
      await release().catch(() => undefined);
      return success(result.data, 200, result.cookies);
    }
    const body = signUpSchema.parse(raw);
    const release = await reserveAttempt(dependencies.connection, dependencies.config, action, body.email, request.headers);
    let claim;
    try { claim = await claimInvitation(dependencies.connection, body.email, body.invitation); }
    catch (error) { if (error instanceof DatabaseError && error.code === 'REGISTRATION_NOT_ALLOWED') throw registrationDenied(); throw error; }
    const signup = createAuth(dependencies.connection, dependencies.config, { userId: claim.registrationClaim!.holder, email: body.email });
    // The request-local signup engine has no mounted native route and cannot
    // create a session. In the event of an ambiguous failure, keep the claim.
    const registered = await signup.api.signUpEmail({ body: { email: body.email, name: body.name, password: body.password },
      headers: libraryHeaders(request, null), asResponse: true });
    if (!registered.ok) {
      if (registered.status >= 500) throw unavailable();
      throw registrationDenied();
    }
    const reply = await registered.json() as { user?: { id?: string }; token?: unknown };
    if (reply.user?.id !== claim.registrationClaim!.holder || reply.token) throw registrationDenied();
    try { await activateRegistration(dependencies.connection, claim); }
    catch (error) { if (error instanceof DatabaseError && error.code === 'REGISTRATION_NOT_ALLOWED') throw registrationDenied(); throw error; }
    const result = await signIn(dependencies, request, { email: body.email, password: body.password });
    await release().catch(() => undefined);
    return success(result.data, 201, result.cookies);
  } catch (error) {
    if (error instanceof AuthFailure) return errorResponse(error);
    if (error instanceof AuthLimited) {
      headers.set('Retry-After', String(error.retryAfter));
      return errorResponse(new AuthFailure(429, 'RATE_LIMITED', 'Too many attempts. Try again later.'));
    }
    if (error instanceof z.ZodError) return errorResponse(new AuthFailure(422, 'VALIDATION_FAILED', 'Review the submitted fields.'));
    // Never forward Better Auth/driver errors or submitted credentials.
    return errorResponse(unavailable());
  }
}
