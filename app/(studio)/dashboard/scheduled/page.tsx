import { CalendarClock } from 'lucide-react';
import { EmptyState, PageHeading } from '@/ui/primitives';

export const metadata = { title: 'Scheduled posts' };
export default function Scheduled() {
  return <><PageHeading title="Scheduled posts" description="Manage upcoming Instagram publications and publishing history." />
    <EmptyState icon={<CalendarClock size={30} aria-hidden="true" />} title="Scheduling is coming later" description="Approved videos will be available to schedule once publishing is connected." /></>;
}
