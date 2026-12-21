import { notFound } from 'next/navigation';
import { steps } from '@/ui/project-shell';
import { Workspace } from '@/ui/workspace';
import { IdeaEditor } from '@/ui/idea-editor';
import { requirePageSession } from '@/auth/page-session';
import { ButtonLink, EmptyState } from '@/ui/primitives';
import { TriangleAlert } from 'lucide-react';
import { authDependencies } from '../../../../src/auth/runtime';
import { projectId } from '../../../../src/projects/model';
import { projectService } from '../../../../src/projects/service';
import { HttpFailure } from '../../../../src/http/request';

export default async function ProjectPage({ params }: {params: Promise<{id: string; step: string}>}) {
  const { id, step } = await params;
  const selected = steps.find(item => item.slug === step);
  const validId = projectId.safeParse(id).success;
  const destination = validId && selected ? `/projects/${id}/${selected.slug}` : '/dashboard';
  const session = await requirePageSession(destination);
  if (!validId || !selected) notFound();
  if (id === 'preview') return <Workspace step={selected.slug} />;
  try {
    const { connection, config } = await authDependencies();
    const project = await projectService(connection, session.workspaceId, config.secret).get(id);
    if (selected.slug === 'idea') return <IdeaEditor key={project.id} project={project} ownerId={session.workspaceId} />;
    return <Workspace step={selected.slug} project={project} />;
  } catch (error) {
    if (error instanceof HttpFailure && error.status === 404) notFound();
    return <main id="main-content" tabIndex={-1} className="project-main">
      <EmptyState icon={<TriangleAlert aria-hidden="true" />} title="Couldn’t open the project"
        description="Try again when your connection is available." action={<ButtonLink href="/dashboard/videos">Back to My Videos</ButtonLink>} />
    </main>;
  }
}
