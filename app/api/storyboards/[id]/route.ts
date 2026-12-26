import { handleProject } from '../../../../src/projects/http.ts';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleProject(request, 'storyboard-read', (await params).id);
}
