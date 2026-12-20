import { Brand, ButtonLink } from '@/ui/primitives';
export default function NotFound() {
  return <div className="public-shell"><header className="public-header"><Brand /></header><main id="main-content" tabIndex={-1} className="not-found"><h1>Page not found</h1><p>This workspace or page is unavailable.</p><ButtonLink href="/dashboard">Back to studio</ButtonLink></main></div>;
}
