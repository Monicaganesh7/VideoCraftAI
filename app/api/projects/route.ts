import { handleProject } from '../../../src/projects/http.ts';

export const runtime = 'nodejs';

export function GET(request: Request) { return handleProject(request, 'list'); }
export function POST(request: Request) { return handleProject(request, 'create'); }
