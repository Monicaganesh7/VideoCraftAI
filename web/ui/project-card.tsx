import { Film } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ProjectView } from '../../src/projects/model';
import { projectIdeaPath } from '../projects/client';

export const statusFilters = [
  ['all', 'All'], ['drafts', 'Drafts'], ['generating', 'Generating'], ['ready', 'Ready'],
  ['scheduled', 'Scheduled'], ['published', 'Published'], ['needs_attention', 'Needs attention']
] as const;

const badges = [
  ['drafts', 'Draft'], ['generating', 'Generating'], ['ready', 'Ready'], ['scheduled', 'Scheduled'],
  ['published', 'Published'], ['needsAttention', 'Needs attention']
] as const;
const updatedDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });

export function ProjectBadges({ flags }: { flags: ProjectView['flags'] }) {
  return <div className="project-badges">{badges.filter(([flag]) => flags[flag]).map(([flag, name]) =>
    <span key={flag} className={'project-badge badge-' + flag}>{name}</span>
  )}</div>;
}

export function ProjectCard({ project, actions }: { project: ProjectView; actions: ReactNode }) {
  return <article className="card library-card">
    <div className="library-art" aria-hidden="true">
      <Film size={30} />
    </div>
    <div className="library-card-content">
      <ProjectBadges flags={project.flags} />
      <h3><Link href={projectIdeaPath(project.id)} prefetch={false}>{project.title}</Link></h3>
      <div className="library-card-footer">
        <small>Updated <time dateTime={project.updatedAt}>{updatedDate.format(new Date(project.updatedAt))}</time></small>
        {actions}
      </div>
    </div>
  </article>;
}
