import { UserRound } from 'lucide-react';
import { ButtonLink, Card, PageHeading } from '@/ui/primitives';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'Profile and settings' };
export default async function Settings() {
  await requirePageSession('/settings');
  return <><PageHeading title="Profile and settings" description="Manage your creator profile, preferences and connected accounts." />
    <Card className="settings-card"><UserRound size={28} aria-hidden="true" /><div><h2>Personal profile</h2><p>Profile and preference editing will be available in a later milestone.</p></div></Card>
    <Card className="settings-card"><div><h2>Connected accounts</h2><p>Manage your Instagram connection.</p></div><ButtonLink href="/settings/instagram" variant="secondary">Instagram connection</ButtonLink></Card></>;
}
