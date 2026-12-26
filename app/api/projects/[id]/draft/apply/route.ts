import { handleProject } from '../../../../../../src/projects/http.ts';

export const runtime = 'nodejs';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleProject(request, 'storyboard-apply', (await params).id);
}
