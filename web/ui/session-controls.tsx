'use client';

import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { signInLocation } from '../../src/auth/navigation';
import { Button } from './primitives';

const sessionChannel = 'videocraft-session';
let signOutInProgress = false;

export function SessionMonitor({ remainingMs }: { remainingMs: number }) {
  useEffect(() => {
    const controller = new AbortController();
    const redirect = (reason: 'expired' | 'disabled' | 'signed-out') =>
      window.location.replace(signInLocation(window.location.pathname, reason));
    let checking = false;
    async function check() {
      if (document.visibilityState !== 'visible' || checking || signOutInProgress) return;
      checking = true;
      try {
        const response = await fetch('/api/session', {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])
        });
        if (!signOutInProgress && response.status === 401) redirect('expired');
        if (!signOutInProgress && response.status === 403) redirect('disabled');
      } catch {
        // A later request still checks the server. Temporary connection loss does not sign out.
      } finally {
        checking = false;
      }
    }
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(sessionChannel) : undefined;
    channel?.addEventListener('message', check);
    const timer = window.setTimeout(() => redirect('expired'), Math.max(0, remainingMs));
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', restore);
    return () => {
      controller.abort();
      channel?.close();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', restore);
    };
  }, [remainingMs]);
  return null;
}

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    if (signOutInProgress) return;
    signOutInProgress = true;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch('/api/session/sign-out', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(15_000)
      });
      if (response.status === 204) {
        if (typeof BroadcastChannel === 'function') {
          const channel = new BroadcastChannel(sessionChannel);
          channel.postMessage('sign-out');
          channel.close();
        }
        window.location.replace(signInLocation('/dashboard', 'signed-out'));
        return;
      }
    } catch {
      // Keep the user on the page with a retry if the server did not confirm sign-out.
    }
    signOutInProgress = false;
    setBusy(false);
    setFailed(true);
  }

  return <div className="sign-out-control">
    <Button variant="quiet" onClick={signOut} disabled={busy} aria-busy={busy}>
      <LogOut size={18} aria-hidden="true" /> {busy ? 'Signing out…' : 'Sign out'}
    </Button>
    {failed && <p className="session-error" role="alert">We could not confirm sign-out. Try again.</p>}
  </div>;
}
