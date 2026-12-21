'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { projectTitle } from '../../src/projects/model';
import { ProjectRequestError, projectErrorMessage, projectIdeaPath, projectResponse, redirectProjectAccess, requestProject } from '../projects/client';
import { Button, ButtonLink, Card, Field } from './primitives';

const pendingCreate = z.object({ title: projectTitle.or(z.literal('')), key: z.string().uuid() });
type PendingCreate = z.infer<typeof pendingCreate>;

export function CreateProject({ ownerId }: { ownerId: string }) {
  const storageKey = 'videocraft:pending-create:' + ownerId;
  const [title, setTitle] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<PendingCreate | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    try {
      const saved = pendingCreate.safeParse(JSON.parse(sessionStorage.getItem(storageKey) ?? 'null'));
      if (saved.success) {
        pending.current = saved.data;
        setTitle(saved.data.title);
        setUncertain(true);
      }
    } catch { /* The current form can still retry without browser storage. */ }
    setReady(true);
  }, [storageKey]);

  function forgetPending() {
    pending.current = null;
    try { sessionStorage.removeItem(storageKey); } catch { /* Browser storage is optional. */ }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submitting.current) return;
    const input = title.trim();
    if (input && !projectTitle.safeParse(input).success) {
      setError('Enter a project title of up to 100 characters.');
      return;
    }
    const attempt = pending.current ?? { title: input, key: crypto.randomUUID() };
    pending.current = attempt;
    try { sessionStorage.setItem(storageKey, JSON.stringify(attempt)); } catch { /* Keep the attempt in memory. */ }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const { data } = await requestProject('/api/projects', projectResponse, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attempt.key },
        body: JSON.stringify(attempt.title ? { title: attempt.title } : {})
      });
      forgetPending();
      window.location.replace(projectIdeaPath(data.id));
      return;
    } catch (cause) {
      if (redirectProjectAccess(cause)) return;
      const unresolved = cause instanceof ProjectRequestError && cause.uncertain;
      setUncertain(unresolved);
      setError(projectErrorMessage(cause));
      if (!unresolved) forgetPending();
    }
    submitting.current = false;
    setBusy(false);
  }

  return <Card className="create-project-card">
    <h1>Create a video</h1>
    <p>Start with a project you can find again in My Videos.</p>
    <form className="project-form" onSubmit={submit} aria-busy={busy}>
      <Field id="new-project-title" label="Project title (optional)" hint="Leave blank to use Untitled video.">
        <input id="new-project-title" className="input" value={title} onChange={event => setTitle(event.target.value)}
          placeholder="Untitled video" autoComplete="off" aria-describedby="new-project-title-hint"
          disabled={!ready || busy || uncertain} />
      </Field>
      {error && <p role="alert" className="project-feedback">{error}</p>}
      {uncertain && <p role="status">Retry to confirm the original creation request.</p>}
      <div className="project-form-actions">
        <ButtonLink href="/dashboard" variant="quiet">Back to dashboard</ButtonLink>
        <Button type="submit" disabled={!ready || busy}>{busy ? 'Creating…' : uncertain ? 'Retry creation' : 'Create video'}</Button>
      </div>
    </form>
  </Card>;
}
