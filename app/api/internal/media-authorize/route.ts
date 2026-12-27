import { authDependencies } from '../../../../src/auth/runtime.ts';
import { authorizeMedia } from '../../../../src/storage/authorize.ts';

export const runtime = 'nodejs';
export function POST(request: Request) {
  return authorizeMedia(request, authDependencies);
}
