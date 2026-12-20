import Image from 'next/image';
import { ArrowLeft } from 'lucide-react';
import { Brand, ButtonLink, Card } from './primitives';
import concept from '../../design/stitch/homepage/images/image_1.png';

export function AccessShell({ registration = false }: {registration?: boolean}) {
  return <div className="access-shell">
    <header className="public-header"><Brand /><ButtonLink href="/" variant="quiet"><ArrowLeft size={18} aria-hidden="true" /> Homepage</ButtonLink></header>
    <main id="main-content" tabIndex={-1} className="access-main">
      <Card className="access-card"><h1>{registration ? 'Create your account' : 'Welcome back'}</h1>
        <p>{registration ? 'Account creation will require an invitation from the studio operator.' : 'Sign in to continue to your creative studio.'}</p>
        <p className="notice">Account access is being prepared. Authentication will be available in a later milestone.</p>
        <ButtonLink href="/dashboard">Explore studio preview</ButtonLink>
        <ButtonLink href={registration ? '/sign-in' : '/sign-up'} variant="quiet">{registration ? 'Already have an account? Sign in' : 'Have an invitation? Create an account'}</ButtonLink>
      </Card>
      <div className="access-art"><Image src={concept} alt="Luminous garden concept artwork" sizes="(max-width: 800px) 1px, 400px" /><div><h2>Turn ideas into motion.</h2><p>VideoCraft AI</p></div></div>
    </main>
  </div>;
}
