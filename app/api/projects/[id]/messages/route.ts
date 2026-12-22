import { after } from 'next/server';
import { handleProject } from '../../../../../src/projects/http.ts';

export const runtime = 'nodejs';
export const maxDuration = 60;
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleProject(request, 'messages', (await params).id, undefined, work => after(() => work().catch(() => undefined)));
}
