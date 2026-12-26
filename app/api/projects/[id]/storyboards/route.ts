import { after } from 'next/server';
import { handleProject } from '../../../../../src/projects/http.ts';

export const runtime = 'nodejs';
export const maxDuration = 120;
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  return handleProject(request, 'storyboard-generate', (await params).id, undefined, work => after(() => work().catch(() => undefined)));
}
export async function GET(request: Request, { params }: Context) {
  return handleProject(request, 'storyboard-list', (await params).id);
}
