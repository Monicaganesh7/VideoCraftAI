'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CircleCheck, CircleAlert, Clock3 } from 'lucide-react';
import { draftCheckpoint, localDraftConfig } from '../../src/projects/draft-model';
import { z } from 'zod';
import type { ProjectView } from '../../src/projects/model';
import { signInLocation } from '../../src/auth/navigation';
import { createIdeaAutosave, draftRecovery, draftTransport, ideaChanges, type AutosaveState } from '../projects/autosave';
import { ProjectRequestError, requestProject } from '../projects/client';
import { ideaRecoveryKey } from '../projects/recovery-storage';
import { IdeaForm, ideaLabels } from './idea-form';
import { Button, ButtonLink, Card } from './primitives';
import { ProjectShell } from './project-shell';
import { Brainstorm } from './brainstorm';
import { VoicePreviews } from './voice-previews';

const labels = { saved: 'Saved', dirty: 'Unsaved changes', saving: 'Saving…', failed: 'Save failed', conflict: 'Draft conflict' };
function message(error: string) {
  switch (error) {
    case 'REVISION_CONFLICT': return 'This draft changed in another tab. Your edits are still here.';
    case 'NOT_FOUND': return 'This project is no longer available.';
    case 'SESSION_EXPIRED': return 'Sign in again to continue editing this draft.';
    case 'ACCESS_DISABLED': return 'Your studio access is unavailable. Contact your studio operator.';
    case 'VALIDATION_FAILED': return 'Review the draft fields and their text limits.';
    default: return 'The draft service could not complete the request. Try again when you’re connected.';
  }
}

export function IdeaEditor({ project, ownerId }: { project: ProjectView; ownerId: string }) {
  const router = useRouter();
  const storageKey = ideaRecoveryKey(ownerId, project.id);
  const destination = `/projects/${encodeURIComponent(project.id)}/idea`;
  const [state, setState] = useState<AutosaveState>();
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, retryLoad] = useState(0);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [restored, setRestored] = useState(false);
  const [leaveBlocked, setLeaveBlocked] = useState(false);
  const controller = useRef<ReturnType<typeof createIdeaAutosave> | null>(null);
  const compareHeading = useRef<HTMLHeadingElement>(null);
  const leaving = useRef(false);

  useEffect(() => {
    let active = true;
    const transport = draftTransport(project.id);
    function publish(next: AutosaveState) {
      setState(next);
      try {
        if (next.status === 'saved') sessionStorage.removeItem(storageKey);
        else {
          const { saved, local, attempted } = next;
          if (!localDraftConfig.safeParse(local).success) throw new Error();
          sessionStorage.setItem(storageKey, JSON.stringify({ saved, local, attempted }));
        }
        setStorageAvailable(true);
      } catch { setStorageAvailable(false); }
    }
    void transport.read().then(initial => {
      if (!active) return;
      let recovery;
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = draftRecovery.safeParse(JSON.parse(raw));
          if (parsed.success && parsed.data.saved.projectId === project.id) recovery = parsed.data;
        }
      } catch { setStorageAvailable(false); }
      controller.current = createIdeaAutosave(initial, transport, publish, recovery);
      setRestored(Boolean(recovery));
      publish(controller.current.snapshot());
    }).catch(error => {
      if (active) setLoadError(error instanceof ProjectRequestError ? error.code : 'CONNECTION');
    });
    return () => {
      active = false;
      controller.current?.dispose();
      controller.current = null;
    };
  }, [project.id, storageKey, loadAttempt]);

  const unsaved = Boolean(state && state.status !== 'saved');
  useEffect(() => {
    if (!unsaved) return;
    function warn(event: BeforeUnloadEvent) {
      if (controller.current?.snapshot().status === 'saved') return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  function navigate(href: string, event: { preventDefault(): void }) {
    const current = controller.current;
    if (href === destination) { event.preventDefault(); return; }
    if (!current || current.snapshot().status === 'saved') return;
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    void current.flushBeforeLeaving().then(saved => {
      if (controller.current !== current) return;
      if (saved) router.push(href);
      else setLeaveBlocked(true);
    }).finally(() => { leaving.current = false; });
  }

  const compare = state?.remote;
  useEffect(() => { if (compare) compareHeading.current?.focus(); }, [compare]);
  const changed = state ? ideaChanges(state.saved.config, state.local) : {};
  const conflicts = compare ? (Object.keys(changed) as (keyof typeof changed)[])
    .filter(field => changed[field] !== compare.config[field]) : [];
  const StatusIcon = state?.status === 'saved' ? CircleCheck : state?.error ? CircleAlert : Clock3;

  return <ProjectShell step="idea" project={project} navigate={navigate} beforeSignOut={async () => {
    const saved = await controller.current?.flushBeforeLeaving() ?? true;
    if (!saved) setLeaveBlocked(true);
    return saved;
  }}>
    {!state ? <Card className="setup-card">
      {loadError ? <>
        <h2>Couldn’t load your draft</h2><p role="alert">{message(loadError)}</p>
        {loadError === 'SESSION_EXPIRED'
          ? <ButtonLink href={signInLocation(destination, 'expired')}>Sign in again</ButtonLink>
          : !['NOT_FOUND', 'ACCESS_DISABLED'].includes(loadError) && <Button onClick={() => {
            setLoadError(''); retryLoad(value => value + 1);
          }}>Try again</Button>}
      </> : <p role="status">Loading draft…</p>}
    </Card> : <IdeaForm config={state.local} edit={changes => controller.current?.edit(changes)} errors={state.fieldErrors}
      storyboardAction={<ButtonLink href={`/projects/${project.id}/storyboard`} onNavigate={event => navigate(`/projects/${project.id}/storyboard`, event)}>
        Continue to storyboard
      </ButtonLink>}
      voicePreviews={<VoicePreviews />}
      assistant={<Brainstorm projectId={project.id} conversationId={project.conversationId} ownerId={ownerId} topic={state.local.topic} canApply={state.status === 'saved'} activeJobId={project.activeJobId}
        saveDraft={async () => { const current = controller.current; return current && await current.flushBeforeLeaving() ? current.snapshot().saved.revision : null; }}
        apply={async (jobId, idea) => controller.current?.selectIdea(idea.topic, async expectedDraftRevision => {
          const { data } = await requestProject(`/api/projects/${encodeURIComponent(project.id)}/ideas/select`, z.object({ data: draftCheckpoint }), {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedDraftRevision, jobId, ideaId: idea.id })
          });
          if (data.projectId !== project.id) throw new ProjectRequestError('CONNECTION', true);
          return data;
        }) ?? false} />}
      feedback={<div className="idea-feedback">
        <div className="idea-save-state" role="status">
          <StatusIcon size={17} aria-hidden="true" />
          <strong>{state.checking ? 'Checking saved draft…' : labels[state.status]}</strong>
        </div>
        {restored && unsaved && storageAvailable && <p>Recovered unsaved input from this tab.</p>}
        {unsaved && !storageAvailable && <p role="alert">This tab couldn’t keep a recovery copy. Save before leaving.</p>}
        {state.error && <div className="idea-save-problem">
          <p role="alert">{message(state.error)}</p>
          {state.error === 'SESSION_EXPIRED'
            ? <ButtonLink href={signInLocation(destination, 'expired')} variant="secondary">Sign in again</ButtonLink>
            : !compare && !['NOT_FOUND', 'ACCESS_DISABLED', 'VALIDATION_FAILED'].includes(state.error) &&
              <Button variant="secondary" disabled={state.checking} onClick={() => void controller.current?.recover()}>
                {state.status === 'conflict' ? 'Review saved version' : 'Check and retry save'}
              </Button>}
        </div>}
        {compare && <section className="idea-conflict" aria-labelledby="idea-conflict-heading">
          <h3 id="idea-conflict-heading" tabIndex={-1} ref={compareHeading}>Choose how to resolve this draft</h3>
          <p>Keeping your edits applies your changes to the latest saved version.</p>
          {conflicts.map(field => <div className="idea-compare" key={field}>
            <strong>{ideaLabels[field]}</strong>
            <div>
              <div><small>Your edit</small><pre>{changed[field] === '' ? '(empty)' : changed[field]}</pre></div>
              <div><small>Saved version</small><pre>{compare.config[field] === '' ? '(empty)' : compare.config[field]}</pre></div>
            </div>
          </div>)}
          <div className="idea-conflict-actions">
            <Button onClick={() => controller.current?.resolve('keep-local')}>Keep my edits and save</Button>
            <Button variant="secondary" onClick={() => controller.current?.resolve('use-remote')}>Use saved version</Button>
          </div>
        </section>}
        {leaveBlocked && unsaved && <div className="idea-save-problem">
          <p role="status">Save or resolve the draft before continuing.</p>
        </div>}
      </div>}
      actions={<Button variant="secondary" disabled={state.status !== 'dirty'} onClick={() => void controller.current?.flush()}>Save now</Button>} />}
  </ProjectShell>;
}
