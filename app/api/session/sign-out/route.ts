import { sessionRoute } from '../../../../src/auth/runtime.ts';
export const runtime = 'nodejs';
export function POST(request: Request) { return sessionRoute(request, 'sign-out'); }
