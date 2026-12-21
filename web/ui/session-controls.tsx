'use client';

import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { signInLocation } from '../../src/auth/navigation';
import { Button } from './primitives';
import { purgeIdeaRecovery } from '../projects/recovery-storage';

const sessionChannel = 'videocraft-session';
let signOutInProgress = false;

export function SessionMonitor({ remainingMs, ownerId }: { remainingMs: number; ownerId: string }) {
  useEffect(() => {
    purgeIdeaRecovery(ownerId);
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
        if (!signOutInProgress && response.ok) {
          const body = await response.json();
          if (typeof body?.data?.workspaceId === 'string' && body.data.workspaceId !== ownerId) {
            purgeIdeaRecovery(body.data.workspaceId);
            window.location.reload();
          }
        }
      } catch {
        // A later request still checks the server. Temporary connection loss does not sign out.
      } finally {
        checking = false;
      }
    }
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(sessionChannel) : undefined;
    channel?.addEventListener('message', event => {
      if (event.data === 'sign-out') purgeIdeaRecovery();
      void check();
    });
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
  }, [remainingMs, ownerId]);
  return null;
}

export function SignOutButton({ beforeSignOut }: { beforeSignOut?: () => Promise<boolean> } = {}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    if (signOutInProgress) return;
    signOutInProgress = true;
    setBusy(true);
    setFailed(false);
    try {
      if (beforeSignOut && !await beforeSignOut()) {
        signOutInProgress = false;
        setBusy(false);
        return;
      }
      const response = await fetch('/api/session/sign-out', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(15_000)
      });
      if (response.status === 204) {
        purgeIdeaRecovery();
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
