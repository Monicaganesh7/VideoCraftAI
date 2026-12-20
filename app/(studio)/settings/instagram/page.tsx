import { Camera } from 'lucide-react';
import { EmptyState, PageHeading } from '@/ui/primitives';

export const metadata = { title: 'Instagram connection' };
export default function InstagramPage() {
  return <><PageHeading title="Instagram connection" description="Your professional Instagram account for publication and scheduling." />
    <EmptyState icon={<Camera size={30} aria-hidden="true" />} title="Connection unavailable" description="Instagram account integration is planned for a later milestone." /></>;
}
