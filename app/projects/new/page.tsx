import { CreateProject } from '@/ui/create-project';
import { requirePageSession } from '@/auth/page-session';
import { Brand } from '@/ui/primitives';

export const metadata = { title: 'Create video' };
export default async function NewProject() {
  const session = await requirePageSession('/projects/new');
  return <div className="project-shell">
    <header className="project-header"><Brand /></header>
    <main id="main-content" tabIndex={-1} className="project-main"><CreateProject ownerId={session.workspaceId} /></main>
  </div>;
}
