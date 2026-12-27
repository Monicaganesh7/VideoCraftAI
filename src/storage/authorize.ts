import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { readSession, type AuthDependencies } from '../auth/http.ts';
import { hash } from '../pipeline/hash.ts';
import { authorizeAsset } from './grants.ts';
import { reserveMedia } from './assets.ts';
import { authorizePath, mediaHeaders, signature } from './gateway.ts';

const payload = z.object({ token: z.string().regex(/^[\w-]{43}$/), method: z.enum(['GET','HEAD']), range: z.string().max(256).optional() }).strict();
export async function authorizeMedia(request: Request, load: () => Promise<AuthDependencies>, secret = process.env.MEDIA_GATEWAY_SECRET ?? '') {
  const headers = mediaHeaders();
  try {
    const url = new URL(request.url);
    const timestamp = request.headers.get('x-media-time') ?? '';
    const nonce = request.headers.get('x-media-nonce') ?? '';
    const mac = request.headers.get('x-media-signature') ?? '';
    if (request.method !== 'POST' || url.pathname !== authorizePath || url.search ||
        !/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 30000 ||
        !/^[a-f0-9-]{36}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(mac) || !request.body) throw Error();
    let body = '';
    const reader = request.body.getReader();
    while (true) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      if (chunk.length + body.length > 1024) throw Error();
      body += new TextDecoder('utf-8', { fatal: true }).decode(chunk);
    }
    const expected = await signature(secret, body, timestamp, nonce);
    if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected)) || Math.abs(Date.now() - Number(timestamp)) > 30000) throw Error();
    const { token } = payload.parse(JSON.parse(body));
    const dependencies = await load();
    const { db } = dependencies.connection;
    const at = new Date();
    await db.collection<{ _id: string; schemaVersion: number; createdAt: Date; updatedAt: Date; expiresAt: Date }>('mediaNonces').insertOne({ _id: hash(nonce), schemaVersion: 1,
      createdAt: at, updatedAt: at, expiresAt: new Date(at.getTime() + 61000) });
    const { workspaceId } = await readSession(dependencies, request.headers);
    const asset = await authorizeAsset(db, workspaceId, token);
    if (!asset && await db.collection('mediaGrants').findOne({ ownerId: workspaceId, tokenHash: hash(token),
      purpose: 'voice_sample', revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } }))
      return new Response(null, { status: 204, headers });
    if (!asset) throw Error();
    await reserveMedia(db, 0);
    return Response.json(asset, { headers });
  } catch { return new Response(null, { status: 404, headers }); }
}
