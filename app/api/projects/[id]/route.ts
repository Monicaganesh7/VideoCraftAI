import { handleProject } from '../../../../src/projects/http.ts';

export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return handleProject(request, 'read', (await params).id);
}
export async function PATCH(request: Request, { params }: Context) {
  return handleProject(request, 'patch', (await params).id);
}
export async function DELETE(request: Request, { params }: Context) {
  return handleProject(request, 'delete', (await params).id);
}
