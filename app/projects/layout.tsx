import type { ReactNode } from 'react';
import { SessionMonitor } from '@/ui/session-controls';
import { pageSession } from '@/auth/page-session';

export default async function ProjectsLayout({ children }: { children: ReactNode }) {
  const { session } = await pageSession();
  return <>
    {session && <SessionMonitor ownerId={session.workspaceId} remainingMs={Date.parse(session.expiresAt) - Date.now()} />}
    {children}
  </>;
}
