import { notFound } from 'next/navigation';
import { steps } from '@/ui/project-shell';
import { Workspace } from '@/ui/workspace';
import { requirePageSession } from '@/auth/page-session';

export default async function ProjectPage({ params }: {params: Promise<{id: string; step: string}>}) {
  const { id, step } = await params;
  const selected = steps.find(item => item.slug === step);
  await requirePageSession(id === 'preview' && selected ? `/projects/preview/${selected.slug}` : '/dashboard');
  if (id !== 'preview' || !selected) notFound();
  return <Workspace step={selected.slug} />;
}
