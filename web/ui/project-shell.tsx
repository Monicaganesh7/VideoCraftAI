import Link from 'next/link';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Brand } from './primitives';
import { SignOutButton } from './session-controls';
import { ProjectBadges } from './project-card';
import type { ProjectView } from '../../src/projects/model';

export const steps = [
  { slug: 'idea', name: 'Idea' },
  { slug: 'storyboard', name: 'Storyboard' },
  { slug: 'video', name: 'Generate & review' },
  { slug: 'publish', name: 'Publish' }
] as const;
export type ProjectStep = typeof steps[number]['slug'];

export function ProjectShell({ step, children, project, navigate, beforeSignOut }: {
  step: ProjectStep; children: ReactNode; project?: ProjectView;
  navigate?: (href: string, event: { preventDefault(): void }) => void;
  beforeSignOut?: () => Promise<boolean>;
}) {
  const id = project?.id ?? 'preview';
  const guard = (href: string) => navigate ? (event: { preventDefault(): void }) => navigate(href, event) : undefined;
  return <div className="project-shell">
    <header className="project-header">
      <Link href="/dashboard" className="back-link" onNavigate={guard('/dashboard')}><ArrowLeft size={18} aria-hidden="true" /><span>Dashboard</span></Link>
      <Brand onNavigate={guard('/')} />
      <SignOutButton beforeSignOut={beforeSignOut} />
    </header>
    <main id="main-content" tabIndex={-1} className="project-main">
      <div className="project-title"><h1>{project?.title ?? 'New video'}</h1>
        {project ? <ProjectBadges flags={project.flags} /> : <span className="muted">Layout preview</span>}</div>
      <nav className="stepper" aria-label="Creation steps">
        <ol>{steps.map(({slug,name}, index) => <li key={slug}>
          <Link href={`/projects/${encodeURIComponent(id)}/${slug}`} onNavigate={guard(`/projects/${encodeURIComponent(id)}/${slug}`)}
            aria-current={slug === step ? 'step' : undefined}>
            <span className="step-number">{index + 1}</span><span>{name}</span>
          </Link>
          {index < steps.length - 1 && <ChevronRight className="step-chevron" size={16} aria-hidden="true" />}
        </li>)}</ol>
      </nav>
      {children}
    </main>
  </div>;
}
