export type ProviderRequestDiagnostic =
  | { kind: 'http'; status: number; elapsedMs: number }
  | { kind: 'transport'; phase: 'before response headers' | 'while reading the response body'; elapsedMs: number;
      timeoutMs: number; timedOut: boolean; status?: number; transportCode?: string }
  | { kind: 'response-size'; status: number; elapsedMs: number };

export class ProviderRequestError extends Error {
  readonly provider: 'Gemini' | 'Groq';
  readonly diagnostic: ProviderRequestDiagnostic;

  constructor(provider: 'Gemini' | 'Groq', message: string, diagnostic: ProviderRequestDiagnostic) {
    super(message);
    this.provider = provider;
    this.diagnostic = diagnostic;
  }
}

const transportCodes = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
  'CERT_HAS_EXPIRED', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ERR_TLS_CERT_ALTNAME_INVALID'
]);

export function safeTransportCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const code = (error as NodeJS.ErrnoException).code;
  if (typeof code === 'string' && transportCodes.has(code)) return code;
  const causes: unknown[] = [error.cause];
  if (error.cause instanceof AggregateError) causes.push(...error.cause.errors);
  for (const cause of causes) {
    const code = (cause as NodeJS.ErrnoException | undefined)?.code;
    if (typeof code === 'string' && transportCodes.has(code)) return code;
  }
}
