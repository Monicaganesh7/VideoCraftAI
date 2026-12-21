import { sessionRoute } from '../../../src/auth/runtime.ts';
export const runtime = 'nodejs';
export function GET(request: Request) { return sessionRoute(request, 'session'); }
