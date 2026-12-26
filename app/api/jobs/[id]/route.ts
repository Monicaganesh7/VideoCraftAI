import { handleProject } from '../../../../src/projects/http.ts';
import { after } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleProject(request, 'cleanup-status', (await params).id, undefined, work => after(() => work().catch(() => undefined)));
}
