import { AccessShell } from '@/ui/access-shell';
import { accessNotice, safeReturnTo } from '../../src/auth/navigation';
import { continueAuthenticated } from '@/auth/page-session';

export const metadata = { title: 'Sign in' };

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { returnTo, reason } = await searchParams;
  const destination = safeReturnTo(returnTo);
  await continueAuthenticated(destination);
  return <AccessShell destination={destination} notice={accessNotice(reason)} />;
}
