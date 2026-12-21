import type { ReactNode } from 'react';
import { StudioShell } from '@/ui/studio-shell';
import { SessionMonitor } from '@/ui/session-controls';
import { pageSession } from '@/auth/page-session';

export default async function StudioLayout({ children }: {children: ReactNode}) {
  const { session } = await pageSession();
  if (!session) return children;
  return <StudioShell>
    <SessionMonitor ownerId={session.workspaceId} remainingMs={Date.parse(session.expiresAt) - Date.now()} />
    {children}
  </StudioShell>;
}
