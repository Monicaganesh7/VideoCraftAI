import { Camera } from 'lucide-react';
import { EmptyState, PageHeading } from '@/ui/primitives';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'Instagram connection' };
export default async function InstagramPage() {
  await requirePageSession('/settings/instagram');
  return <><PageHeading title="Instagram connection" description="Your professional Instagram account for publication and scheduling." />
    <EmptyState icon={<Camera size={30} aria-hidden="true" />} title="Connection unavailable" description="Instagram account integration is planned for a later milestone." /></>;
}
