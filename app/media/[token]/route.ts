import { authDependencies } from '../../../src/auth/runtime.ts';
import { readSession } from '../../../src/auth/http.ts';
import { readVoiceSample } from '../../../src/ideas/voices.ts';
import { randomUUID } from 'node:crypto';

export const runtime = 'nodejs';
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Request-Id': 'req_' + randomUUID(), 'X-Content-Type-Options': 'nosniff' });
  try {
    const dependencies = await authDependencies();
    const owner = (await readSession(dependencies, request.headers)).workspaceId;
    const audio = await readVoiceSample(dependencies.connection.db, owner, (await params).token);
    if (!audio) throw Error();
    headers.set('Content-Type', 'audio/mpeg'); headers.set('Accept-Ranges', 'bytes'); headers.set('Content-Disposition', 'inline');
    const range = request.headers.get('range');
    if (!range) {
      headers.set('Content-Length', String(audio.length));
      return new Response(request.method === 'HEAD' ? null : new Uint8Array(audio), { headers });
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, audio.length - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(Number(match[2]), audio.length - 1) : audio.length - 1;
    if (!match || !match[1] && !match[2] || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= audio.length || start > end) {
      headers.set('Content-Range', `bytes */${audio.length}`); return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${audio.length}`); headers.set('Content-Length', String(end - start + 1));
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(audio.subarray(start, end + 1)), { status: 206, headers });
  } catch { return new Response(null, { status: 404, headers }); }
}
export const HEAD = GET;
