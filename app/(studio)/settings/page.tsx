import { UserRound } from 'lucide-react';
import { ButtonLink, Card, PageHeading } from '@/ui/primitives';

export const metadata = { title: 'Profile and settings' };
export default function Settings() {
  return <><PageHeading title="Profile and settings" description="Manage your creator profile, preferences and connected accounts." />
    <Card className="settings-card"><UserRound size={28} aria-hidden="true" /><div><h2>Personal profile</h2><p>Account and preference management will be connected after authentication.</p></div></Card>
    <Card className="settings-card"><div><h2>Connected accounts</h2><p>Manage your Instagram connection.</p></div><ButtonLink href="/settings/instagram" variant="secondary">Instagram connection</ButtonLink></Card></>;
}
