'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Film, Sparkles } from 'lucide-react';
import { z } from 'zod';
import type { Scene } from '../../src/contracts/plan';
import type { storyboardService } from '../../src/storyboards/service';
import type { ProjectView } from '../../src/projects/model';
import { workingDraft } from '../../src/projects/draft-model';
import {
  approvalRequest, approvalView, revisionRequest, acceptedStoryboard, applyRequest, generateRequest, pilotTopic, storyboardJobView, storyboardList, storyboardView,
  type StoryboardJobView, type StoryboardView
} from '../../src/storyboards/model';
import { Diagram } from '../../src/video/Film';
import { ProjectRequestError, redirectProjectAccess, requestProject } from '../projects/client';
import { createStoryboardAutosave, storyboardRecovery, storyboardTransport, type EditorState } from '../projects/storyboard-autosave';
import { storyboardRecoveryKey } from '../projects/recovery-storage';
import { SceneEditor } from './scene-editor';
import { Button, ButtonLink, Card, EmptyState } from './primitives';
import { ProjectShell } from './project-shell';

type Storyboards = ReturnType<typeof storyboardService>;
type Status = Awaited<ReturnType<Storyboards['status']>>;
type History = z.infer<typeof storyboardList>;
const pendingSchema = z.object({ key: z.string().uuid(), body: z.union([generateRequest, revisionRequest]) }).strict();
type Pending = z.infer<typeof pendingSchema>;
const jobResponse = z.object({ data: storyboardJobView });
const acceptedResponse = z.object({ data: acceptedStoryboard });
const versionResponse = z.object({ data: storyboardView });
const appliedResponse = z.object({ data: workingDraft });
const saveLabels = { saved: 'Saved', dirty: 'Unsaved changes', saving: 'Saving…', failed: 'Save failed', conflict: 'Draft conflict' };
const isRunning = (job?: StoryboardJobView | null) => job?.state === 'queued' || job?.state === 'running';
const retrySame = (error: unknown) => error instanceof ProjectRequestError &&
  ['CONNECTION', 'COMMAND_IN_PROGRESS', 'SERVICE_UNAVAILABLE'].includes(error.code);

function feedback(error: unknown) {
  const code = error instanceof ProjectRequestError ? error.code : '';
  switch (code) {
    case 'REVISION_CONFLICT': return 'The saved Idea changed. Refresh this workspace and review it before continuing.';
    case 'STORYBOARD_BRIEF_REQUIRED': return 'Save a topic or script in Idea before generating the storyboard.';
    case 'PILOT_BRIEF_REQUIRED': return 'Use the public evaluation topic shown above, Educational, 30 seconds, with empty notes, script and audience.';
    case 'PILOT_PERMIT_USED': return 'The single approved evaluation request has been used.';
    case 'STORYBOARD_UNAVAILABLE': return 'Storyboard generation is awaiting owner approval.';
    case 'STORYBOARD_SETUP_REQUIRED': return 'Ask the operator to complete storyboard database setup.';
    case 'PROJECT_BUSY': return 'Another content operation is running. Refresh to check its status.';
    case 'RATE_LIMITED': return 'The request limit has been reached. Check with the operator before requesting another run.';
    case 'PAID_QUOTE_REQUIRED': return 'Refresh the workspace and review the current paid estimate before generating.';
    case 'PAID_BUDGET_EXHAUSTED': return 'The remaining paid evaluation budget is insufficient.';
    case 'CONTENT_HASH_CHANGED': return 'Refresh and review this version before applying.';
    default: return 'Couldn’t confirm the request. Check your connection.';
  }
}
function post(body: unknown, key: string) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(body) };
}

function ScenePreview({ scene }: { scene: Scene }) {
  const end = scene.estimatedSeconds * 30;
  const track = { sceneId: scene.id, start: 0, end, words: [], captions: [], beats: [], events: [] };
  return <figure className="storyboard-preview">
    <div className="storyboard-frame" data-tone={scene.composition?.tone ?? 'dark'}>
      <strong>{scene.composition?.headline.join(' ') ?? scene.purpose}</strong>
      <div role="img" aria-label={scene.visual.objects.flatMap(object => {
        if (object.kind === 'semantic') return [object.label ?? object.asset.replaceAll('-', ' ')];
        if (object.kind === 'label') return [object.text];
        if (object.kind === 'connector' && object.text) return [object.text];
        return [];
      }).join(', ') || scene.purpose}>
        <Diagram scene={scene} track={track} frame={end - 1} />
      </div>
    </div>
    <figcaption className="muted">Storyboard visualization · estimated timing</figcaption>
  </figure>;
}

export function StoryboardWorkspace({ project, ownerId, status, initialHistory, initialVersion }: {
  project: ProjectView; ownerId: string; status: Status; initialHistory: History; initialVersion: StoryboardView | null
}) {
  const router = useRouter();
  const url = '/api/projects/' + encodeURIComponent(project.id);
  const storageKey = `videocraft:storyboard:v1:${ownerId}:${project.id}`;
  const [requestJob, setRequestJob] = useState<StoryboardJobView | null>(null);
  const [requestedId, setRequestedId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [ready, setReady] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [scope, setScope] = useState('scene');
  const [confirmReview, setConfirmReview] = useState<number | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);
  const [lastApproval, setLastApproval] = useState<z.infer<typeof approvalView> | null>(null);
  const [working, setWorking] = useState(false);
  const [issue, setIssue] = useState('');
  const [pollIssue, setPollIssue] = useState(false);
  const [revisionIssue, setRevisionIssue] = useState<number | null>(null);
  const [historyPage, setHistoryPage] = useState<History | null>(null);
  const [selected, setSelected] = useState<StoryboardView | null>(null);
  const [sceneId, setSceneId] = useState<string>();
  const [panel, setPanel] = useState<'sequence' | 'preview' | 'editor'>('sequence');
  const [editor, setEditor] = useState<EditorState>({ saved: status.draft, local: status.draft.editablePlan, status: 'saved' });
  const [storageAvailable, setStorageAvailable] = useState(true);
  const controller = useRef<ReturnType<typeof createStoryboardAutosave> | null>(null);
  const leaving = useRef(false);
  const recoveryKey = storyboardRecoveryKey(ownerId, project.id);
  const applyKey = useRef<{ key: string; hash: string; revision: number } | null>(null);
  const draftRevision = editor.saved.revision, draftStoryboard = editor.saved.sourceStoryboardId;
  const unsaved = editor.status !== 'saved';
  const job = status.job && (!requestJob || requestJob.id === status.job.id && !isRunning(status.job))
    ? status.job : requestJob ?? status.job;
  const pollingId = requestedId ?? (isRunning(job) ? job?.id : null);
  const history = historyPage ?? initialHistory;
  const version = selected ?? initialVersion;
  const editing = Boolean(editor.local && (unsaved || !selected));
  const content = editing ? editor.local : version?.content;
  const scenes = content?.scenes ?? [];
  const sceneIndex = Math.max(0, scenes.findIndex(item => item.id === sceneId));
  const scene = scenes[sceneIndex];
  const total = scenes.reduce((sum, item) => sum + item.estimatedSeconds, 0);
  const start = scenes.slice(0, sceneIndex).reduce((sum, item) => sum + item.estimatedSeconds, 0);
  const busy = Boolean(pollingId || status.busy);
  const earlierFailure = editing || job?.sourceDraftRevision !== draftRevision;
  const conflict = revisionIssue === draftRevision;

  const approval = [lastApproval, status.approval].find(item => item?.reviewedDraftRevision === draftRevision &&
    item.reviewedDraftHash === editor.saved.contentHash);
  const conversation = status.revisionLog.filter(item => item.source === version?.id);
  const reviewDisabled = working || unsaved || conflict || busy || Boolean(pending);
  const initialDraft = useRef(status.draft);
  useEffect(() => {
    let recovery;
    try {
      const raw = sessionStorage.getItem(recoveryKey);
      if (raw) recovery = storyboardRecovery.parse(JSON.parse(raw));
    } catch { setStorageAvailable(false); }
    controller.current = createStoryboardAutosave(initialDraft.current, storyboardTransport(project.id), next => {
      setEditor(next);
      try {
        if (next.status === 'saved') sessionStorage.removeItem(recoveryKey);
        else {
          const { saved, local, attempted } = next;
          sessionStorage.setItem(recoveryKey, JSON.stringify(storyboardRecovery.parse({ saved, local, attempted })));
        }
        setStorageAvailable(true);
      } catch { setStorageAvailable(false); }
    }, recovery);
    return () => { controller.current?.dispose(); controller.current = null; };
  }, [project.id, recoveryKey]);

  useEffect(() => {
    if (status.draft.revision > (controller.current?.snapshot().saved.revision ?? 0))
      controller.current?.replace(status.draft);
  }, [status.draft]);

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

  async function finishEditing() {
    const saved = await controller.current?.flushBeforeLeaving();
    if (!saved) setIssue('Resolve the draft save before leaving this workspace.');
    return Boolean(saved);
  }

  function navigate(href: string, event: { preventDefault(): void }) {
    if (controller.current?.snapshot().status === 'saved') return;
    event.preventDefault();
    if (leaving.current) return;
    leaving.current = true;
    void finishEditing().then(saved => { if (saved) router.push(href); }).finally(() => { leaving.current = false; });
  }

  function editScenes(next: Scene[]) {
    if (!editing || !editor.local || working || pending || editor.status === 'conflict' || editor.checking) return;
    setIssue('');
    controller.current?.edit({ ...editor.local, scenes: next });
  }

  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from >= scenes.length || to >= scenes.length || from === to) return;
    const next = [...scenes];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setSceneId(item.id);
    editScenes(next);
  }

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) setPending(pendingSchema.parse(JSON.parse(saved)));
    } catch { /* A missing recovery record does not hide persisted jobs. */ }
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (!pollingId || pollIssue) return;
    const polling = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      try {
        const { data } = await requestProject('/api/jobs/' + encodeURIComponent(id), jobResponse, { signal: polling.signal });
        if (polling.signal.aborted) return;
        if (data.id !== id || data.projectId !== project.id) throw new ProjectRequestError('CONNECTION', true);
        setRequestJob(data);
        if (isRunning(data)) timer = setTimeout(() => void poll(id), 2500);
        else {
          setRequestedId(null);
          if (data.result) {
            setSelected(null);
            setHistoryPage(null);
            setSceneId(undefined);
            if (controller.current?.snapshot().status === 'saved') await loadVersion(data.result.storyboardId);
          }
          router.refresh();
        }
      } catch (error) {
        if (!polling.signal.aborted && !redirectProjectAccess(error)) setPollIssue(true);
      }
    }
    void poll(pollingId);
    return () => { polling.abort(); clearTimeout(timer); };
  }, [pollingId, pollIssue, project.id, router]);

  function clearPending() {
    setPending(null);
    try { sessionStorage.removeItem(storageKey); } catch { /* Browser may disable storage. */ }
  }

  async function approve() {
    if (reviewDisabled || confirmReview !== draftRevision || !editing || !editor.saved.validation.valid) return;
    setWorking(true);
    setIssue('');
    const body = approvalRequest.parse({ expectedDraftRevision: draftRevision, expectedContentHash: editor.saved.contentHash, approve: true });
    try {
      const { data } = await requestProject(url + '/storyboard-approvals', z.object({ data: approvalView }),
        post(body, crypto.randomUUID()));
      if (data.reviewedDraftHash !== body.expectedContentHash || data.reviewedDraftRevision !== draftRevision)
        throw new ProjectRequestError('CONNECTION', true);
      setLastApproval(data);
      setHistoryPage(null);
      setConfirmReview(null);
      router.refresh();
    } catch (error) {
      if (!redirectProjectAccess(error)) setIssue(retrySame(error) ? 'Refresh to check the saved approval.' : feedback(error));
    } finally { setWorking(false); }
  }

  async function generate(revision?: z.infer<typeof revisionRequest>) {
    if (working || unsaved || (!pending && (busy || conflict || (!revision && status.unavailable) || !status.hasBrief))) return;
    setWorking(true);
    setIssue('');
    const command = pending ?? { key: crypto.randomUUID(), body: revision ?? {
      expectedDraftRevision: draftRevision, ...(status.paidQuote ? { paidQuoteHash: status.paidQuote.requestHash } : {})
    } };
    setPending(command);
    try { sessionStorage.setItem(storageKey, JSON.stringify(command)); } catch { /* Keep the key in this tab's component state. */ }
    try {
      const { data } = await requestProject(url + ('source' in command.body ? '/revisions' : '/storyboards'), acceptedResponse, post(command.body, command.key));
      clearPending();
      setPollIssue(false);
      setRequestedId(data.jobId);
      setInstruction('');
    } catch (error) {
      if (redirectProjectAccess(error)) return;
      if (!retrySame(error)) clearPending();
      if (error instanceof ProjectRequestError && error.code === 'REVISION_CONFLICT') setRevisionIssue(draftRevision);
      setIssue(retrySame(error) ? 'Couldn’t confirm submission. Check the same request to recover its status.' : feedback(error));
    } finally { setWorking(false); }
  }

  async function loadVersion(id: string) {
    setWorking(true);
    setIssue('');
    try {
      const { data } = await requestProject('/api/storyboards/' + encodeURIComponent(id), versionResponse);
      if (data.projectId !== project.id || data.id !== id) throw new ProjectRequestError('CONNECTION');
      setSelected(data);
      setRestoreTarget(null);
      setSceneId(undefined);
      setPanel('sequence');
    } catch (error) { if (!redirectProjectAccess(error)) setIssue(feedback(error)); }
    finally { setWorking(false); }
  }

  async function moreHistory(cursor: string) {
    setWorking(true);
    setIssue('');
    try {
      const next = await requestProject(url + '/storyboards?cursor=' + encodeURIComponent(cursor), storyboardList);
      if (next.data.some(item => item.projectId !== project.id)) throw new ProjectRequestError('CONNECTION');
      const known = new Set(history.data.map(item => item.id));
      setHistoryPage({ data: [...history.data, ...next.data.filter(item => !known.has(item.id))], page: next.page });
    } catch (error) { if (!redirectProjectAccess(error)) setIssue(feedback(error)); }
    finally { setWorking(false); }
  }

  async function apply(version: StoryboardView) {
    setWorking(true);
    setIssue('');
    const body = applyRequest.parse({ expectedDraftRevision: draftRevision, storyboardId: version.id, expectedContentHash: version.contentHash });
    const existing = applyKey.current;
    const hash = version.id + ':' + version.contentHash;
    const key = existing?.hash === hash && existing.revision === draftRevision ? existing.key : crypto.randomUUID();
    applyKey.current = { key, hash, revision: draftRevision };
    try {
      const { data } = await requestProject(url + '/draft/apply', appliedResponse, post(body, key));
      if (data.projectId !== project.id || data.sourceStoryboardId !== version.id) throw new ProjectRequestError('CONNECTION', true);
      controller.current?.replace(data);
      setSelected(null);
      setRestoreTarget(null);
      setPanel('editor');
      applyKey.current = null;
      router.refresh();
    } catch (error) {
      if (redirectProjectAccess(error)) return;
      if (!retrySame(error)) applyKey.current = null;
      if (error instanceof ProjectRequestError && error.code === 'REVISION_CONFLICT') setRevisionIssue(draftRevision);
      setIssue(feedback(error));
    } finally { setWorking(false); }
  }

  return <ProjectShell step="storyboard" project={project} navigate={navigate} beforeSignOut={async () => {
    if (!await finishEditing()) return false;
    clearPending();
    return true;
  }}>
    <Card className="storyboard-toolbar">
      <div><h2>Storyboard</h2>
        {status.pilot && !status.unavailable && <p className="muted">Provider evaluation · “{pilotTopic}” · Educational · 30 seconds. Leave notes, script and audience empty.</p>}
        {status.paidQuote && !status.unavailable && <p>{status.paidQuote.model} · Estimated reservation {'$'}{(status.paidQuote.estimateMicros / 1_000_000).toFixed(6)}</p>}
        {!status.hasBrief && <p>Save a topic or script in <ButtonLink variant="quiet" href={`/projects/${project.id}/idea`}>Idea</ButtonLink>.</p>}
        {status.unavailable && <p className="muted">{status.unavailable}</p>}
        <div role="status">
          {busy && <p>{job?.state === 'queued' ? 'Storyboard generation queued…' : status.busy ? 'Another content operation is running.' : 'Generating storyboard…'}</p>}
          {!busy && job?.state === 'succeeded' && job.result?.storyboardId !== draftStoryboard && <p>Storyboard saved. Review it before applying.</p>}
          {editing && <p className="scene-status">{saveLabels[editor.status]} · Revision {draftRevision}</p>}
        </div>
        {job?.error && !busy && <details className="generation-diagnostics" key={job.id}>
          <summary>{job.type === 'revision' ? 'Revision needs attention' : earlierFailure ? 'Previous generation failed' : 'Generation failed'} · Revision {job.sourceDraftRevision}</summary>
          <p>{job.error.message}</p>
          <p>{job.error.code} · {job.error.correlationId}</p>
        </details>}
        {issue && <p role="alert">{issue}</p>}
        {pollIssue && <p role="alert">Couldn’t check storyboard status.</p>}
      </div>
      <div className="storyboard-actions">
        {(conflict || status.busy) && <Button variant="secondary" disabled={unsaved} onClick={() => router.refresh()}>Refresh workspace</Button>}
        {pollIssue && <Button variant="secondary" onClick={() => setPollIssue(false)}>Check status</Button>}
        {pending ? <Button disabled={working || unsaved} onClick={() => void generate()}>Check submission</Button>
          : <Button disabled={!ready || busy || conflict || working || unsaved || Boolean(status.unavailable) || !status.hasBrief}
            onClick={() => void generate()}><Sparkles size={18} aria-hidden="true" /> {status.paidQuote ? 'Approve paid generation' : 'Generate storyboard'}</Button>}
      </div>
    </Card>
    {unsaved && !storageAvailable && <p role="alert">This tab cannot store these changes for recovery. Keep it open until saved.</p>}
    {editor.error && <Card className="scene-recovery">
      <p role="alert">{editor.remote ? 'The saved draft changed. Compare both copies before choosing one.' :
        editor.error === 'INVALID_SCENE' || editor.error === 'VALIDATION_FAILED' ? 'Check the highlighted fields and scene limits.' :
        editor.error === 'PAYLOAD_TOO_LARGE' ? 'The draft is too large. Shorten the text before saving.' :
        'Could not confirm the save. Check the saved draft to recover your changes.'}</p>
      {!editor.remote && <Button variant="secondary" disabled={editor.checking} onClick={() => void controller.current?.recover()}>
        {editor.checking ? 'Checking…' : 'Check saved draft'}</Button>}
      {editor.remote && <div className="scene-pair">
        {[editor.remote.editablePlan, editor.local].map((plan, index) => <details key={index}>
          <summary>{index ? 'Your changes' : 'Saved draft'} · {plan?.scenes.length ?? 0} scenes</summary>
          {plan?.scenes.map(item => <div key={item.id}>
            <h4>{item.composition?.headline.join(' ') ?? item.purpose}</h4>
            {item.narration.map(block => <p key={block.id}>{block.text}</p>)}
            <p>{item.visual.objects.map(object => object.kind === 'label' ? object.text : object.kind === 'semantic'
              ? object.label ?? object.asset : object.kind === 'connector' ? object.text : '').filter(Boolean).join(' · ')}</p>
          </div>)}
        </details>)}
        <Button variant="secondary" onClick={() => { controller.current?.resolve(false); setSelected(null); setIssue(''); router.refresh(); }}>
          Use saved draft</Button>
        {editor.remote.sourceStoryboardId === draftStoryboard && editor.remote.editablePlan &&
          <Button onClick={() => { controller.current?.resolve(true); setIssue(''); }}>Replace with my edits</Button>}
      </div>}
    </Card>}
    {content && scene ? <div className="storyboard-grid" data-panel={panel}>
      <div className="scene-tabs" role="group" aria-label="Storyboard panels">
        {(['sequence', 'preview', 'editor'] as const).map(name => <Button key={name} variant="secondary"
          aria-pressed={panel === name} onClick={() => setPanel(name)}>
          {name === 'sequence' ? 'Scenes' : name === 'editor' && !editing ? 'Script' : name}
        </Button>)}
      </div>
      <Card className="storyboard-sequence">
        <h3>Storyboard sequence</h3>
        <p className="muted">{scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'} · {total}s estimated</p>
        <ol>{scenes.map((item, index) => <li key={item.id} draggable={editing && !working && !pending && !editor.remote}
          onDragStart={event => event.dataTransfer.setData('application/x-videocraft-scene', item.id)}
          onDragOver={event => { if (editing && event.dataTransfer.types.includes('application/x-videocraft-scene')) event.preventDefault(); }}
          onDrop={event => {
            event.preventDefault();
            const id = event.dataTransfer.getData('application/x-videocraft-scene');
            move(scenes.findIndex(value => value.id === id), index);
          }}>
          <Button variant="secondary" aria-pressed={item.id === scene.id} onClick={() => setSceneId(item.id)}>
            <strong>{index + 1}. {item.composition?.headline.join(' ') ?? item.purpose}</strong><span>{item.estimatedSeconds}s</span>
          </Button>
        </li>)}</ol>
      </Card>
      <Card className="storyboard-panel scene-preview-panel">
        <h3>Scene preview</h3><ScenePreview scene={scene} />
        <h4>Scene visual description</h4>
        <p>{scene.purpose} · {scene.visual.mode === 'component' ? scene.visual.component.replace(/([a-z])([A-Z])/g, '$1 $2')
          : scene.visual.objects.filter(item => item.kind === 'semantic').map(item => item.asset.replaceAll('-', ' ')).join(' · ')}</p>
        <h4>Motion</h4>
        <ul>{scene.composition?.beats.map(beat => <li key={beat.id}>
          {beat.preset === 'trace' ? 'Trace connection' : beat.preset === 'activate' ? 'Activate subject' : 'Focus'} on “{beat.cue.phrase}”
        </li>)}</ul>
      </Card>
      {editing ? <SceneEditor key={scene.id} scene={scene} index={sceneIndex} count={scenes.length} start={start}
        disabled={working || Boolean(pending) || editor.status === 'conflict' || Boolean(editor.checking)}
        update={next => editScenes(scenes.map(item => item.id === scene.id ? next : item))}
        move={to => move(sceneIndex, to)}
        remove={() => {
          if (scenes.length < 2) return;
          const next = scenes.filter(item => item.id !== scene.id);
          setSceneId(next[Math.min(sceneIndex, next.length - 1)].id);
          editScenes(next);
        }} /> : <Card className="storyboard-panel scene-editor">
        <h3>{scene.purpose}</h3>
        <h4>Narration script</h4>
        {scene.narration.map(block => <p key={block.id}>{block.text}</p>)}
      </Card>}
      <Card className="storyboard-apply">
        <div><h3>{content.title}</h3><p className="muted">{total}s estimated · {scenes.length} scenes · Target {content.input.targetSeconds}s{version?.mode === 'fixture' ? ' · Offline fixture' : ''}</p>
          {editing ? <p>Working draft · {editor.saved.stale ? 'Earlier Idea settings' : 'Applied storyboard'}</p>
            : version && version.sourceDraftRevision !== draftRevision && <p>This version was generated from an earlier draft. Applying it keeps your current Idea settings.</p>}
          {editing && editor.saved.validation.issues.length > 0 && <div role="alert">
            <p><strong>Working draft issues</strong></p>
            {editor.saved.validation.issues.map(item => <p key={item.path + item.message}>{item.message.replace('STORYBOARD_PACING: ', '')}</p>)}
          </div>}
          {content.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
        </div>
        {status.reviewEnabled && editing && <div className="review-controls" key={draftRevision}>
          {approval ? <p role="status">Approved · Revision {draftRevision}</p> :
            <>{confirmReview === draftRevision && <p>Approve the saved narration, scene order and visuals for revision {draftRevision}?</p>}
              <div className="storyboard-actions">
                {confirmReview === draftRevision && <Button variant="secondary" onClick={() => setConfirmReview(null)}>Cancel</Button>}
                <Button disabled={reviewDisabled || !editor.saved.validation.valid || editor.saved.stale}
                  onClick={() => confirmReview === draftRevision ? void approve() : setConfirmReview(draftRevision)}>
                  {confirmReview === draftRevision ? 'Confirm approval' : 'Approve storyboard'}
                </Button>
              </div></>}
        </div>}
        {version && !editing && <div className="review-controls">
          {restoreTarget === version.id && <p>Replace the working draft with this version? Saved versions stay in history.</p>}
          <div className="storyboard-actions">
            {restoreTarget === version.id && <Button variant="secondary" onClick={() => setRestoreTarget(null)}>Cancel</Button>}
            <Button disabled={reviewDisabled} onClick={() => {
              if (editor.local && restoreTarget !== version.id) setRestoreTarget(version.id);
              else void apply(version);
            }}>{restoreTarget === version.id ? 'Confirm replacement' : version.state === 'approved' ? 'Restore storyboard' : 'Apply storyboard'}</Button>
          </div>
        </div>}
        {version?.changeSummary && !editing && <div className="scene-script">
          <p>{version.changeSummary}</p>
          <p>Changed scenes · {scenes.flatMap((item, index) => version.changedSceneIds.includes(item.id) ? [index + 1] : []).join(', ') || 'None'}</p>
        </div>}
        <details className="scene-script">
          <summary>Combined narration</summary>
          {scenes.map((item, index) => <p key={item.id}><strong>Scene {index + 1}</strong> {item.narration.map(block => block.text).join(' ')}</p>)}
        </details>
      </Card>
    </div> : <EmptyState icon={<Film aria-hidden="true" />} title="No storyboard yet" description="Generate a storyboard to review the narration, scene visuals and estimated timing." />}
    {status.reviewEnabled && version && scene && <Card className="review-controls">
      <h3>Request a revision</h3>
      <p className="muted">Offline fixture · Source version {version.sourceDraftRevision} · {version.title}</p>
      {editing && <p>Revisions use the saved version. Select an approved snapshot below to include manual edits.</p>}
      {conversation.length > 0 && <details>
        <summary>Recent requests for this version</summary>
        {conversation.map(item => <p key={item.id}><strong>{item.role === 'user' ? 'You' : 'Revision'}</strong> {item.text}</p>)}
      </details>}
      <label>Scope<select value={scope} onChange={event => setScope(event.target.value)}>
        <option value="scene">Scene {sceneIndex + 1}</option><option value="all">Entire storyboard</option>
      </select></label>
      <label>Instruction<textarea value={instruction} maxLength={4000} rows={3}
        placeholder="Use light tone" onChange={event => setInstruction(event.target.value)} /></label>
      <p className="muted">Try “Use light tone” or “Replace "old words" with "new words" in narration”.</p>
      {job?.type === 'revision' && job.error && !busy && <p role="alert">{job.error.message}</p>}
      <Button disabled={reviewDisabled || !instruction.trim()} onClick={() => void generate({
        expectedDraftRevision: draftRevision, source: { kind: 'storyboard', id: version.id, hash: version.contentHash },
        instruction: instruction.trim(), ...(scope === 'scene' ? { sceneId: scene.id } : {})
      })}>Request revision</Button>
    </Card>}
    {history.data.length > 0 && <Card className="storyboard-history">
      <h3>Storyboard versions</h3>
      {!editing && editor.local && <Button variant="secondary" onClick={() => {
        setSelected(null); setSceneId(undefined); setPanel('editor');
      }}>Return to working draft</Button>}
      <ul>{history.data.map(item => <li key={item.id}><Button variant="secondary" aria-pressed={!editing && version?.id === item.id}
        disabled={working || unsaved} onClick={() => void loadVersion(item.id)}>{item.title} · {item.estimatedDurationSeconds}s · Rev {item.sourceDraftRevision}{item.state === 'approved' ? ' · Approved' : ''}{draftStoryboard === item.id ? ' · Applied' : ''}</Button></li>)}</ul>
      {history.page.nextCursor && <Button variant="quiet" disabled={working} onClick={() => void moreHistory(history.page.nextCursor!)}>More versions</Button>}
    </Card>}
  </ProjectShell>;
}
