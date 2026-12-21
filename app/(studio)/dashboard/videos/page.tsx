import { Library, Plus } from 'lucide-react';
import { ButtonLink, EmptyState, PageHeading } from '@/ui/primitives';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'My videos' };
export default async function Videos() {
  await requirePageSession('/dashboard/videos');
  return <><PageHeading title="My videos" description="Manage your video projects and saved drafts." action={<ButtonLink href="/projects/new"><Plus size={18} aria-hidden="true" /> Create video</ButtonLink>} />
    <EmptyState icon={<Library size={30} aria-hidden="true" />} title="No project library yet" description="Project storage and library filters will be connected in the project management milestones." /></>;
}
