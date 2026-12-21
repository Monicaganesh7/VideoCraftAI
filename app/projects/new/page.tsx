import { Workspace } from '@/ui/workspace';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'Create video' };
export default async function NewProject() {
  await requirePageSession('/projects/new');
  return <Workspace step="idea" />;
}
