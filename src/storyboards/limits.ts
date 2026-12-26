import 'server-only';

export function storyboardDailyLimit(kind: 'free' | 'paid', env: Record<string, string | undefined> = process.env) {
  if (env.NODE_ENV !== 'development') return 1;
  const value = kind === 'paid' ? env.VIDEOCRAFT_STORYBOARD_PAID_DAILY_LIMIT : env.VIDEOCRAFT_STORYBOARD_FREE_DAILY_LIMIT;
  return value && /^[1-5]$/.test(value) ? Number(value) : 1;
}
