import { AccessShell } from '@/ui/access-shell';
import { safeReturnTo } from '../../src/auth/navigation';
import { continueAuthenticated } from '@/auth/page-session';

export const metadata = { title: 'Invitation registration' };

export default async function SignUp({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const destination = safeReturnTo((await searchParams).returnTo);
  await continueAuthenticated(destination);
  return <AccessShell registration destination={destination} />;
}
