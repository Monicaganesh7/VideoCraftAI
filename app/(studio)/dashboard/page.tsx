import { Film, Plus, Sparkles } from 'lucide-react';
import { ButtonLink, Card, EmptyState, PageHeading } from '@/ui/primitives';
import { requirePageSession } from '@/auth/page-session';

export const metadata = { title: 'Studio' };
export default async function Dashboard() {
  await requirePageSession('/dashboard');
  return <>
    <PageHeading title="Your creative studio" description="A space to shape your next short-form story." action={<ButtonLink href="/projects/new"><Plus size={18} aria-hidden="true" /> Create video</ButtonLink>} />
    <Card className="create-card">
      <div><div className="hero-kicker"><Sparkles size={18} aria-hidden="true" /> Creative workspace</div>
        <h2>What will you create today?</h2>
        <p>Start with a topic, supporting notes or an existing script.</p>
        <ButtonLink href="/projects/new">Start creating <Plus size={17} aria-hidden="true" /></ButtonLink>
      </div>
      <div className="inspiration"><h3>Inspiration</h3><ul><li>How coral reefs build underwater cities</li><li>Why the sky changes color at dusk</li><li>How solar panels make electricity</li></ul></div>
    </Card>
    <div className="section-heading"><h2>Recent projects</h2><ButtonLink href="/dashboard/videos" variant="quiet">My videos</ButtonLink></div>
    <EmptyState icon={<Film size={29} aria-hidden="true" />} title="Your stories start here" description="Saved projects will appear here when project management is connected." action={<ButtonLink href="/projects/new" variant="secondary">Open creation workspace</ButtonLink>} />
  </>;
}
