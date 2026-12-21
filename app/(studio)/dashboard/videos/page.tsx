import { Plus } from 'lucide-react';
import { ButtonLink, PageHeading } from '@/ui/primitives';
import { ProjectLibrary } from '@/ui/project-library';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'My videos' };
export default async function Videos() {
  await requirePageSession('/dashboard/videos');
  return <>
    <PageHeading title="My Videos" description="Find and manage your video projects." action={<ButtonLink href="/projects/new"><Plus size={18} aria-hidden="true" /> Create video</ButtonLink>} />
    <ProjectLibrary />
  </>;
}
