import { Film, ListVideo, Upload } from 'lucide-react';
import { EmptyState } from './primitives';
import { ProjectShell, type ProjectStep } from './project-shell';
import type { ProjectView } from '../../src/projects/model';
import { IdeaForm } from './idea-form';

const futureSteps = {
  storyboard: { icon: <ListVideo aria-hidden="true" />, title: 'Storyboard', description: 'Review narration, scene visuals and timing here once a storyboard has been generated.' },
  video: { icon: <Film aria-hidden="true" />, title: 'Generate & review', description: 'Preview and review the completed video after storyboard approval and production.' },
  publish: { icon: <Upload aria-hidden="true" />, title: 'Publish', description: 'Download, publish or schedule an approved final video here.' }
};

export function Workspace({ step, project }: {step: ProjectStep; project?: ProjectView}) {
  return <ProjectShell step={step} project={project}>
    {step === 'idea' ? <IdeaForm />
      : <EmptyState {...futureSteps[step]} />}
  </ProjectShell>;
}
