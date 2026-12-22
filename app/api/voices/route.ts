import { handleProject } from '../../../src/projects/http.ts';

export const runtime = 'nodejs';
export async function GET(request: Request) { return handleProject(request, 'voices'); }
