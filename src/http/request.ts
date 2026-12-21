import 'server-only';

export class HttpFailure extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const maxBody = 256 * 1024;

export async function readJsonBody(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new HttpFailure(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json.');
  const declared = Number(request.headers.get('content-length'));
  if (declared > maxBody) throw new HttpFailure(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpFailure(400, 'MALFORMED_JSON', 'Provide a JSON object.');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBody) {
        await reader.cancel();
        throw new HttpFailure(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch (error) {
    if (error instanceof HttpFailure) throw error;
    throw new HttpFailure(400, 'MALFORMED_JSON', 'Invalid JSON body.');
  } finally { reader.releaseLock(); }
}
