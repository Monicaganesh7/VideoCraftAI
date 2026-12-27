import 'server-only';
import { createHmac } from 'node:crypto';
import { hash } from '../pipeline/hash.ts';

export const maxBytes = 128 * 1024 * 1024;
export type ObjectRef = { objectKey: string; sha256: string; bytes: number; contentType: string };
export interface PrivateStore {
  put(ref: ObjectRef, data: Buffer): Promise<void>;
  read(ref: ObjectRef): Promise<Buffer>;
}

export function verifyBytes(ref: ObjectRef, data: Buffer) {
  if (!data.length || data.length > maxBytes || data.length !== ref.bytes || hash(data) !== ref.sha256)
    throw Error('Media integrity check failed');
}

export function r2Store(env = process.env, send = fetch): PrivateStore {
  const { R2_ACCOUNT_ID: account, R2_BUCKET: bucket, R2_ACCESS_KEY_ID: access, R2_SECRET_ACCESS_KEY: secret } = env;
  if (env.R2_ENABLED !== 'true' || !account || !/^[a-f0-9]{32}$/.test(account) ||
      !bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
      !access || !/^[a-zA-Z0-9]{16,64}$/.test(access) || !secret) throw Error('Private storage unavailable');
  const host = account + '.r2.cloudflarestorage.com';
  async function request(ref: ObjectRef, body?: Buffer) {
    if (!/^owners\/[\w-]+\/projects\/[\w-]+\/versions\/[\w-]+\/attempts\/[\w-]+\/[\w-]+\.[a-z0-9]+$/.test(ref.objectKey))
      throw Error('Invalid media path');
    const path = '/' + bucket + '/' + ref.objectKey;
    const method = body ? 'PUT' : 'GET';
    const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const payload = body ? ref.sha256 : hash('');
    const headers: Record<string, string> = { host, 'x-amz-date': date, 'x-amz-content-sha256': payload };
    if (body) Object.assign(headers, { 'content-type': ref.contentType, 'if-none-match': '*', 'x-amz-meta-sha256': ref.sha256 });
    const names = Object.keys(headers).sort();
    const signed = names.join(';');
    const canonical = names.map(name => name + ':' + headers[name] + '\n').join('');
    const scope = date.slice(0, 8) + '/auto/s3/aws4_request';
    const message = ['AWS4-HMAC-SHA256', date, scope, hash([method, path, '', canonical, signed, payload].join('\n'))].join('\n');
    const signingKey = scope.split('/').reduce<Buffer>((key, part) => createHmac('sha256', key).update(part).digest(), Buffer.from('AWS4' + secret));
    const signature = createHmac('sha256', signingKey).update(message).digest('hex');
    headers.authorization = 'AWS4-HMAC-SHA256 Credential=' + access + '/' + scope + ', SignedHeaders=' + signed + ', Signature=' + signature;
    try {
      return await send('https://' + host + path, { method, headers, body: body && new Uint8Array(body),
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(60_000) });
    } catch { throw Error('Private storage request failed'); }
  }
  return {
    async put(ref, data) {
      verifyBytes(ref, data);
      const response = await request(ref, data);
      await response.body?.cancel();
      if (response.status !== 200 && response.status !== 412) throw Error('Upload unconfirmed');
    },
    async read(ref) {
      const response = await request(ref);
      const headers = response.headers;
      if (response.status !== 200 || !response.body || ref.bytes > maxBytes || ref.bytes < 1 ||
          headers.get('content-length') !== String(ref.bytes) || headers.get('content-type') !== ref.contentType ||
          headers.get('x-amz-meta-sha256') !== ref.sha256) {
        await response.body?.cancel();
        throw Error('Media unavailable');
      }
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      const reader = response.body.getReader();
      while (true) {
        const { value: chunk, done } = await reader.read();
        if (done) break;
        bytes += chunk.length;
        if (bytes > ref.bytes) {
          await reader.cancel();
          throw Error('Oversized media');
        }
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      verifyBytes(ref, data);
      return data;
    }
  };
}
