'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { projectTitle, type ProjectView } from '../../src/projects/model';
import { deleteResponse, ProjectRequestError, projectErrorMessage, projectResponse, redirectProjectAccess, requestProject } from '../projects/client';
import { Button, Field } from './primitives';

export type ProjectAction = { kind: 'rename' | 'delete'; project: ProjectView };

export function ProjectDialog({ action, close, complete, deletionKey }: {
  action: ProjectAction; close: () => void; complete: (message: string) => void; deletionKey: (project: ProjectView) => string;
}) {
  const [project, setProject] = useState(action.project);
  const [title, setTitle] = useState(action.project.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ProjectRequestError>();
  const pending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const deleting = action.kind === 'delete';
  const path = '/api/projects/' + encodeURIComponent(project.id);
  const needsReload = error?.code === 'REVISION_CONFLICT' || (!deleting && error?.uncertain);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>(deleting ? '[data-cancel]' : 'input')?.focus();
    return () => { if (element?.open) element.close(); };
  }, [deleting]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || needsReload) return;
    if (!deleting && !projectTitle.safeParse(title).success) {
      setError(new ProjectRequestError('VALIDATION_FAILED'));
      return;
    }
    pending.current = true;
    setBusy(true);
    setError(undefined);
    const headers = { 'Content-Type': 'application/json' };
    try {
      if (deleting) {
        await requestProject(path, deleteResponse, {
          method: 'DELETE', headers: { ...headers, 'Idempotency-Key': deletionKey(project) },
          body: JSON.stringify({ expectedRevision: project.revision, confirm: true })
        });
        complete('Project deleted.');
      } else {
        await requestProject(path, projectResponse, {
          method: 'PATCH', headers, body: JSON.stringify({ expectedRevision: project.revision, title: title.trim() })
        });
        complete('Project renamed.');
      }
    } catch (cause) {
      if (!redirectProjectAccess(cause)) setError(cause instanceof ProjectRequestError ? cause : new ProjectRequestError('CONNECTION', true));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function reload() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const { data } = await requestProject(path, projectResponse);
      if (!deleting && error?.uncertain && title.trim() === data.title) {
        complete('Project renamed.');
        return;
      }
      setProject(data);
      setError(undefined);
    } catch (cause) {
      if (!redirectProjectAccess(cause)) {
        if (cause instanceof ProjectRequestError && cause.code === 'NOT_FOUND') complete('Project is no longer available.');
        else setError(new ProjectRequestError('REVISION_CONFLICT'));
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="project-dialog" aria-labelledby="project-dialog-title"
    aria-describedby="project-dialog-description" onCancel={event => { event.preventDefault(); if (!pending.current) close(); }}>
    <h2 id="project-dialog-title">{deleting ? 'Delete this project?' : 'Rename project'}</h2>
    <p id="project-dialog-description">{deleting
      ? <>“{project.title}” will be removed from your studio. This cannot be undone.</>
      : <>Current title · {project.title}</>}</p>
    <form className="project-form" onSubmit={save} aria-busy={busy}>
      {!deleting && <Field id="project-rename-title" label="Project title">
        <input id="project-rename-title" className="input" value={title} onChange={event => setTitle(event.target.value)}
          aria-invalid={error?.code === 'VALIDATION_FAILED' || undefined} disabled={busy} required />
      </Field>}
      {error && <p className="project-feedback" role="alert">{projectErrorMessage(error)}</p>}
      <div className="project-form-actions">
        <Button data-cancel variant="quiet" disabled={busy} onClick={close}>Cancel</Button>
        {error?.code === 'NOT_FOUND'
          ? <Button variant="secondary" onClick={() => complete('Project is no longer available.')}>Refresh projects</Button>
          : needsReload
            ? <Button variant="secondary" disabled={busy} onClick={() => void reload()}>Reload current details</Button>
            : <Button type="submit" className={deleting ? 'delete-project-button' : ''} disabled={busy}>
              {busy ? 'Working…' : deleting ? (error?.uncertain ? 'Retry deletion' : 'Delete project') : 'Save changes'}
            </Button>}
      </div>
    </form>
  </dialog>;
}
