import { CalendarClock } from 'lucide-react';
import { EmptyState, PageHeading } from '@/ui/primitives';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'Scheduled posts' };
export default async function Scheduled() {
  await requirePageSession('/dashboard/scheduled');
  return <><PageHeading title="Scheduled posts" description="Manage upcoming Instagram publications and publishing history." />
    <EmptyState icon={<CalendarClock size={30} aria-hidden="true" />} title="Scheduling is coming later" description="Approved videos will be available to schedule once publishing is connected." /></>;
}
