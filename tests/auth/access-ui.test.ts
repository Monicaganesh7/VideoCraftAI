import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signInSchema, signUpSchema } from '../../src/auth/credentials.ts';
import { accessNotice, safeReturnTo, signInLocation } from '../../src/auth/navigation.ts';

test('auth forms share backend field validation and preserve case-sensitive values', () => {
  const password = 'A password 123 ';
  const invitation = 'abc-DEF_123';
  assert.deepEqual(signUpSchema.parse({
    email: ' Studio@Example.Test ', name: ' Studio User ', password, invitation
  }), { email: 'studio@example.test', name: 'Studio User', password, invitation });
  assert.equal(signInSchema.safeParse({ email: 'studio@example.test', password: 'x' }).success, true);
  assert.equal(signUpSchema.safeParse({ email: 'studio@example.test', name: 'Studio', password: 'short', invitation }).success, false);
  assert.equal(signUpSchema.safeParse({ email: 'studio@example.test', name: 'Studio', password }).success, false);
});

test('auth redirects only to implemented private pages and notices are allowlisted', () => {
  assert.equal(safeReturnTo('/projects/preview/storyboard'), '/projects/preview/storyboard');
  assert.equal(safeReturnTo('/projects/prj_saved-project/idea'), '/projects/prj_saved-project/idea');
  assert.equal(safeReturnTo('/projects/prj_saved-project/%2e%2e'), '/dashboard');
  assert.equal(signInLocation('/settings/instagram', 'expired'), '/sign-in?returnTo=%2Fsettings%2Finstagram&reason=expired');
  for (const rejected of ['https://example.test/', '//example.test/', '/\\example.test', '/%2Fexample.test',
    '/dashboard?other=true', '/projects/other/idea', '/sign-up', ['/settings', '/dashboard'], undefined]) {
    assert.equal(safeReturnTo(rejected), '/dashboard');
  }
  assert.match(accessNotice('expired') ?? '', /session has ended/);
  assert.equal(accessNotice('toString'), undefined);
  assert.equal(accessNotice(['expired']), undefined);
});
