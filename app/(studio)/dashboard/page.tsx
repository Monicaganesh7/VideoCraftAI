import Image from 'next/image';
import { Plus } from 'lucide-react';
import { ButtonLink, Card, PageHeading } from '@/ui/primitives';
import { ProjectLibrary } from '@/ui/project-library';
import { requirePageSession } from '@/auth/page-session';
import storyboard from '../../../design/stitch/dashboard/images/image_7.png';

export const metadata = { title: 'Studio' };
export default async function Dashboard() {
  const session = await requirePageSession('/dashboard');
  const name = session.user.name.trim().split(/\s+/u)[0];
  return <>
    <PageHeading title={name ? `Welcome back, ${name}` : 'Welcome back'} description="Pick up where you left off or start a new video." />
    <Card className="create-card studio-create-card">
      <div>
        <h2>What will you create today?</h2>
        <p>Open a new project in your creative studio.</p>
        <ButtonLink href="/projects/new"><Plus size={18} aria-hidden="true" /> Create video</ButtonLink>
      </div>
      <div className="studio-create-art" aria-hidden="true"><Image src={storyboard} alt="" sizes="(min-width: 761px) 340px, 1px" /></div>
    </Card>
    <ProjectLibrary recent />
  </>;
}
