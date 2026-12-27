export const authorizePath = '/api/internal/media-authorize';
export async function signature(secret: string, body: string, timestamp: string, nonce: string) {
  if (secret.length < 32) throw Error('Gateway unavailable');
  const encode = (value: string) => new TextEncoder().encode(value);
  const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  const digest = hex(await crypto.subtle.digest('SHA-256', encode(body)));
  const key = await crypto.subtle.importKey('raw', encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encode(['POST', authorizePath, digest, timestamp, nonce].join('\n'))));
}

export function mediaHeaders() {
  return new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
}

export function mediaRange(headers: Headers, size: number, range: string | null) {
  headers.set('Accept-Ranges', 'bytes');
  if (range === null) {
    headers.set('Content-Length', String(size));
    return { status: 200, offset: 0, length: size };
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!match || !Number.isSafeInteger(start) || start >= size || start > end ||
      !Number.isSafeInteger(Number(match[2]))) {
    headers.set('Content-Range', 'bytes */' + size);
    return { status: 416, offset: 0, length: 0 };
  }
  const length = end - start + 1;
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(length));
  return { status: 206, offset: start, length };
}
