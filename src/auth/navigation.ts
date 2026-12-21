const destinations = [
  '/dashboard', '/dashboard/videos', '/dashboard/scheduled', '/settings', '/settings/instagram',
  '/projects/new'
];
const projectDestination = /^\/projects\/(?:preview|prj_[A-Za-z0-9_-]{1,124})\/(?:idea|storyboard|video|publish)$/;

export function safeReturnTo(value: unknown) {
  return typeof value === 'string' && (destinations.includes(value) || projectDestination.test(value)) ? value : '/dashboard';
}

const notices = {
  expired: 'Your session has ended. Sign in again to return to your workspace.',
  disabled: 'Your studio access is unavailable. Contact your studio operator for help.',
  unavailable: 'The studio could not verify your session. Try again in a moment.',
  'signed-out': 'You have signed out.'
} as const;

export type AccessReason = keyof typeof notices;

export function accessNotice(value: unknown) {
  return typeof value === 'string' && Object.hasOwn(notices, value) ? notices[value as AccessReason] : undefined;
}

export function signInLocation(destination: string, reason?: AccessReason) {
  const query = new URLSearchParams();
  const returnTo = safeReturnTo(destination);
  if (returnTo !== '/dashboard') query.set('returnTo', returnTo);
  if (reason) query.set('reason', reason);
  return query.size ? '/sign-in?' + query : '/sign-in';
}
