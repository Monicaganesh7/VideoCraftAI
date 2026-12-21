import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Spline } from 'lucide-react';
import { Brand } from './primitives';
import { AccessForm } from './access-form';
import { signInLocation } from '../../src/auth/navigation';
import portrait from '../../design/stitch/sign-in/images/image_1.png';
import storyboard from '../../design/stitch/sign-in/images/storyboard.png';

export function AccessShell({ registration = false, destination, notice }: {
  registration?: boolean; destination: string; notice?: string;
}) {
  const signUp = destination === '/dashboard' ? '/sign-up' : '/sign-up?' + new URLSearchParams({ returnTo: destination });
  return <div className="access-shell">
    <main id="main-content" tabIndex={-1} className="access-main">
      <header className="access-header">
        <Brand />
        <Link href="/" className="back-link"><ArrowLeft size={18} aria-hidden="true" /> <span>Homepage</span></Link>
      </header>
      <section className="access-content">
        <div>
          <h1>{registration ? 'Create your account' : 'Welcome back'}</h1>
          <p>{registration ? 'Use the email address and invitation code provided by your studio operator.'
            : 'Sign in to continue to your creative studio.'}</p>
        </div>
        {notice && <p className="access-notice" role="status">{notice}</p>}
        <AccessForm registration={registration} destination={destination} />
        <div className="access-help">
          <p>{registration ? 'Already have an account? ' : 'Have an invitation code? '}
            <Link href={registration ? signInLocation(destination) : signUp}>{registration ? 'Sign in' : 'Create an account'}</Link>
          </p>
          {!registration && <p>Need access or password help? Contact your studio operator.</p>}
        </div>
      </section>
    </main>
    <aside className="access-art" aria-hidden="true">
      <div className="access-showcase">
        <div className="access-prompt"><span />{registration ? 'How deep-sea creatures create light.' : 'Why do fireflies glow in the dark?'}</div>
        <div className="access-composition">
          <div className="access-portrait">
            <Image src={portrait} alt="" sizes="(min-width: 960px) 240px, 1px" />
            <div className="access-portrait-caption"><small>9:16</small><strong>Living Cold Light</strong></div>
          </div>
          <div className="access-art-stack">
            <div className="access-frame"><Image src={storyboard} alt="" sizes="(min-width: 960px) 230px, 1px" /></div>
            <div className="access-motion"><Spline size={45} strokeWidth={1.2} /><span /></div>
          </div>
        </div>
      </div>
    </aside>
  </div>;
}
