'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { signInSchema, signUpSchema } from '../../src/auth/credentials';
import { Button, Field } from './primitives';

type FieldName = 'name' | 'email' | 'password' | 'invitation';
type FieldErrors = Partial<Record<FieldName, string>>;

export function AccessForm({ registration, destination }: { registration: boolean; destination: string }) {
  const action = registration ? 'sign-up' : 'sign-in';
  const endpoint = '/api/session/' + action;
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const submitting = useRef(false);
  const feedback = useRef<HTMLParagraphElement>(null);

  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    if (message) feedback.current?.focus();
  }, [message]);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(0), cooldown);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submitting.current || cooldown) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (typeof data.invitation === 'string') data.invitation = data.invitation.trim();
    const result = (registration ? signUpSchema : signInSchema).safeParse(data);
    setMessage('');
    if (!result.success) {
      const fieldErrors: Record<string, string[] | undefined> = result.error.flatten().fieldErrors;
      const next: FieldErrors = {};
      for (const name of ['name', 'email', 'password', 'invitation'] as const) {
        if (fieldErrors[name]?.[0]) next[name] = fieldErrors[name][0];
      }
      setErrors(next);
      const first = Object.keys(next)[0];
      if (first) (form.elements.namedItem(first) as HTMLInputElement | null)?.focus();
      return;
    }

    setErrors({});
    submitting.current = true;
    setBusy(true);
    setVisible(false);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result.data), signal: AbortSignal.timeout(20_000)
      });
      if (response.status === (registration ? 201 : 200)) {
        window.location.replace(destination);
        return;
      }
      if (response.status === 429) {
        const seconds = Math.min(900, Math.max(1, Number(response.headers.get('Retry-After')) || 60));
        setCooldown(seconds * 1000);
        setMessage(`Too many attempts. Try again in about ${Math.ceil(seconds / 60)} min.`);
      } else if (response.status === 401 && !registration) {
        setMessage('The email or password is incorrect. Contact your studio operator if you need help.');
      } else if (response.status === 403 && registration) {
        setMessage('We could not register you with these details. Check your invitation and email, or contact your studio operator.');
      } else if (response.status === 422) {
        setMessage('Review the fields and try again.');
      } else {
        setMessage(registration ? 'We could not confirm registration. Try signing in or contact your studio operator.'
          : 'Sign-in is temporarily unavailable. Try again in a moment.');
      }
    } catch {
      setMessage(registration ? 'We could not confirm registration. Check your connection, then try signing in.'
        : 'We could not reach sign-in. Check your connection and try again.');
    }
    submitting.current = false;
    setBusy(false);
  }

  function fieldError(name: FieldName) {
    return {
      'aria-invalid': errors[name] ? true : undefined,
      'aria-describedby': errors[name] ? `access-${name}-hint` : undefined,
      onChange: () => { if (errors[name]) setErrors(current => ({ ...current, [name]: undefined })); }
    };
  }

  return <form className="access-form" method="post" action={endpoint} noValidate onSubmit={submit} aria-busy={busy}>
    <noscript><p className="access-notice">Enable JavaScript to use studio access.</p></noscript>
    {message && <p className="access-message" role="alert" tabIndex={-1} ref={feedback}>{message}</p>}
    <fieldset disabled={!ready || busy}>
      {registration && <Field label="Full name" id="access-name" hint={errors.name}>
        <input id="access-name" className="input" name="name" autoComplete="name" required
          placeholder="Aarav Mehta" {...fieldError('name')} />
      </Field>}
      <Field label="Email address" id="access-email" hint={errors.email}>
        <input id="access-email" className="input" name="email" type="email" autoComplete="username"
          autoCapitalize="none" spellCheck={false} required maxLength={254} placeholder="name@studio.com" {...fieldError('email')} />
      </Field>
      <Field label="Password" id="access-password" hint={errors.password ?? (registration ? 'Use at least 12 characters.' : undefined)}>
        <div className="access-password">
          <input id="access-password" className="input" name="password" type={visible ? 'text' : 'password'} required
            autoComplete={registration ? 'new-password' : 'current-password'} maxLength={128}
            placeholder="Enter your password" {...fieldError('password')}
            aria-describedby={errors.password || registration ? 'access-password-hint' : undefined} />
          <button type="button" className="password-toggle" aria-label={visible ? 'Hide password' : 'Show password'}
            onClick={() => setVisible(current => !current)}>
            {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>
      </Field>
      {registration && <Field label="Invitation code" id="access-invitation" hint={errors.invitation}>
        <input id="access-invitation" className="input" name="invitation" autoComplete="off" autoCapitalize="none"
          spellCheck={false} required placeholder="Enter your invitation code" {...fieldError('invitation')} />
      </Field>}
      <Button type="submit" className="access-submit" disabled={Boolean(cooldown)}>
        {busy && <LoaderCircle size={18} aria-hidden="true" className="access-spinner" />}
        {registration ? (busy ? 'Creating account…' : 'Create account') : (busy ? 'Signing in…' : 'Sign in')}
      </Button>
    </fieldset>
    <span className="visually-hidden" role="status">{busy ? (registration ? 'Creating account' : 'Signing in') : ''}</span>
  </form>;
}
