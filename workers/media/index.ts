import { authorizePath, mediaHeaders, mediaRange, signature } from '../../src/storage/gateway.ts';

type ObjectInfo = { size: number; customMetadata?: { sha256?: string }; httpMetadata?: { contentType?: string } };
type Bindings = {
  APP_ORIGIN: string;
  MEDIA_GATEWAY_SECRET: string;
  MEDIA: {
    head(key: string): Promise<ObjectInfo | null>;
    get(key: string, options: { range: { offset: number; length: number } }): Promise<(ObjectInfo & { body: ReadableStream }) | null>;
  };
};

export default {
  fetch(request: Request, env: Bindings) {
    return deliver(request, env);
  }
};

export async function deliver(request: Request, env: Bindings, send = fetch) {
    const headers = mediaHeaders();
    const deny = () => new Response(null, { status: 404, headers });
    try {
      const url = new URL(request.url);
      const token = /^\/media\/([\w-]{43})$/.exec(url.pathname)?.[1];
      const origin = request.headers.get('origin');
      const cookie = request.headers.get('cookie');
      if (!token || url.search || !cookie || url.origin !== env.APP_ORIGIN || !env.APP_ORIGIN.startsWith('https://') ||
          (origin && origin !== env.APP_ORIGIN) || !['GET','HEAD'].includes(request.method)) return deny();
      const range = request.headers.get('range');
      const body = JSON.stringify({ token, method: request.method, range: range ?? undefined });
      const timestamp = String(Date.now()), nonce = crypto.randomUUID();
      const result = await send(env.APP_ORIGIN + authorizePath, { method: 'POST', body, redirect: 'error',
        headers: { cookie, 'Content-Type': 'application/json', 'x-media-time': timestamp, 'x-media-nonce': nonce,
          'x-media-signature': await signature(env.MEDIA_GATEWAY_SECRET, body, timestamp, nonce) } });
      // A same-origin Worker subrequest reaches the app's existing local catalog.
      if (result.status === 204) return await send(request, { redirect: 'error' });
      if (!result.ok) return deny();
      const asset = await result.json();
      if (!Number.isSafeInteger(asset.bytes) || asset.bytes < 1 || !['audio/mpeg','image/png','video/mp4'].includes(asset.contentType) ||
          !['inline','attachment'].includes(asset.disposition) || !/^[a-f0-9]{64}$/.test(asset.sha256) ||
          !/^owners\/[\w-]+\/projects\/[\w-]+\/versions\/[\w-]+\/attempts\/[\w-]+\/[\w-]+\.(mp4|mp3|png)$/.test(asset.objectKey)) return deny();
      const selected = mediaRange(headers, asset.bytes, range);
      const head = request.method === 'HEAD' || selected.status === 416;
      const object = head ? await env.MEDIA.head(asset.objectKey) :
        await env.MEDIA.get(asset.objectKey, { range: { offset: selected.offset, length: selected.length } });
      if (!object || object.size !== asset.bytes || object.customMetadata?.sha256 !== asset.sha256 ||
          object.httpMetadata?.contentType !== asset.contentType) {
        if (object && 'body' in object) await (object.body as ReadableStream).cancel();
        return new Response(null, { status: 404, headers: mediaHeaders() });
      }
      headers.set('Content-Type', asset.contentType);
      headers.set('Content-Disposition', asset.disposition === 'attachment' ? 'attachment; filename="video.mp4"' : 'inline');
      return new Response(object && 'body' in object ? object.body as ReadableStream : null, { status: selected.status, headers });
    } catch { return new Response(null, { status: 404, headers: mediaHeaders() }); }
}
