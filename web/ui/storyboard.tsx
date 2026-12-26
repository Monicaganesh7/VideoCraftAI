'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Film, Sparkles } from 'lucide-react';
import { z } from 'zod';
import type { Scene } from '../../src/contracts/plan';
import type { storyboardService } from '../../src/storyboards/service';
import type { ProjectView } from '../../src/projects/model';
import { draftCheckpoint } from '../../src/projects/draft-model';
import {
  acceptedStoryboard, applyRequest, generateRequest, pilotTopic, storyboardJobView, storyboardList, storyboardView,
  type StoryboardJobView, type StoryboardView
} from '../../src/storyboards/model';
import { Diagram } from '../../src/video/Film';
import { ProjectRequestError, redirectProjectAccess, requestProject } from '../projects/client';
import { Button, ButtonLink, Card, EmptyState } from './primitives';
import { ProjectShell } from './project-shell';

type Storyboards = ReturnType<typeof storyboardService>;
type Status = Awaited<ReturnType<Storyboards['status']>>;
type History = z.infer<typeof storyboardList>;
const pendingSchema = z.object({ key: z.string().uuid(), body: generateRequest }).strict();
type Pending = z.infer<typeof pendingSchema>;
const jobResponse = z.object({ data: storyboardJobView });
const acceptedResponse = z.object({ data: acceptedStoryboard });
const versionResponse = z.object({ data: storyboardView });
const appliedResponse = z.object({ data: draftCheckpoint.extend({ stale: z.boolean(), sourceStoryboardId: z.string() }) });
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
  const [working, setWorking] = useState(false);
  const [issue, setIssue] = useState('');
  const [pollIssue, setPollIssue] = useState(false);
  const [revisionIssue, setRevisionIssue] = useState<number | null>(null);
  const [historyPage, setHistoryPage] = useState<History | null>(null);
  const [selected, setSelected] = useState<StoryboardView | null>(null);
  const [sceneIndex, selectScene] = useState(0);
  const [applied, setApplied] = useState<{ id: string; revision: number; stale: boolean } | null>(null);
  const applyKey = useRef<{ key: string; hash: string; revision: number } | null>(null);
  const adopted = applied && applied.revision >= status.revision ? applied : null;
  const draftRevision = adopted?.revision ?? status.revision, draftStoryboard = adopted?.id ?? status.currentStoryboardId;
  const job = status.job && (!requestJob || requestJob.id === status.job.id && !isRunning(status.job))
    ? status.job : requestJob ?? status.job;
  const pollingId = requestedId ?? (isRunning(job) ? job?.id : null);
  const history = historyPage ?? initialHistory;
  const version = selected ?? initialVersion;
  const scene = version?.content.scenes[sceneIndex] ?? version?.content.scenes[0];
  const busy = Boolean(pollingId || status.busy);
  const conflict = revisionIssue === draftRevision;

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) setPending(pendingSchema.parse(JSON.parse(saved)));
    } catch { /* A missing recovery record does not hide persisted jobs. */ }
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    if (!pollingId || pollIssue) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      try {
        const { data } = await requestProject('/api/jobs/' + encodeURIComponent(id), jobResponse, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (data.id !== id || data.projectId !== project.id) throw new ProjectRequestError('CONNECTION', true);
        setRequestJob(data);
        if (isRunning(data)) timer = setTimeout(() => void poll(id), 2500);
        else {
          setRequestedId(null);
          if (data.result) { setSelected(null); setHistoryPage(null); selectScene(0); }
          router.refresh();
        }
      } catch (error) {
        if (!controller.signal.aborted && !redirectProjectAccess(error)) setPollIssue(true);
      }
    }
    void poll(pollingId);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [pollingId, pollIssue, project.id, router]);

  function clearPending() {
    setPending(null);
    try { sessionStorage.removeItem(storageKey); } catch { /* Browser may disable storage. */ }
  }

  async function generate() {
    if (working || (!pending && (busy || conflict || status.unavailable || !status.hasBrief))) return;
    setWorking(true);
    setIssue('');
    const command = pending ?? { key: crypto.randomUUID(), body: {
      expectedDraftRevision: draftRevision, ...(status.paidQuote ? { paidQuoteHash: status.paidQuote.requestHash } : {})
    } };
    setPending(command);
    try { sessionStorage.setItem(storageKey, JSON.stringify(command)); } catch { /* Keep the key in this tab's component state. */ }
    try {
      const { data } = await requestProject(url + '/storyboards', acceptedResponse, post(command.body, command.key));
      clearPending();
      setPollIssue(false);
      setRequestedId(data.jobId);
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
      selectScene(0);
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
      setApplied({ id: version.id, revision: data.revision, stale: data.stale });
      applyKey.current = null;
      router.refresh();
    } catch (error) {
      if (redirectProjectAccess(error)) return;
      if (!retrySame(error)) applyKey.current = null;
      if (error instanceof ProjectRequestError && error.code === 'REVISION_CONFLICT') setRevisionIssue(draftRevision);
      setIssue(feedback(error));
    } finally { setWorking(false); }
  }

  return <ProjectShell step="storyboard" project={project} beforeSignOut={async () => { clearPending(); return true; }}>
    <Card className="storyboard-toolbar">
      <div><h2>Storyboard</h2>
        {status.pilot && !status.unavailable && <p className="muted">Provider evaluation · “{pilotTopic}” · Educational · 30 seconds. Leave notes, script and audience empty.</p>}
        {status.paidQuote && !status.unavailable && <p>{status.paidQuote.model} · Estimated reservation {'$'}{(status.paidQuote.estimateMicros / 1_000_000).toFixed(6)}</p>}
        {!status.hasBrief && <p>Save a topic or script in <ButtonLink variant="quiet" href={`/projects/${project.id}/idea`}>Idea</ButtonLink>.</p>}
        {status.unavailable && <p className="muted">{status.unavailable}</p>}
        <div role="status">
          {busy && <p>{job?.state === 'queued' ? 'Storyboard generation queued…' : status.busy ? 'Another content operation is running.' : 'Generating storyboard…'}</p>}
          {!busy && job?.state === 'succeeded' && job.result?.storyboardId !== draftStoryboard && <p>Storyboard saved. Review it before applying.</p>}
          {adopted && <p>{adopted.stale ? 'Storyboard applied. It uses earlier Idea settings.' : 'Storyboard applied to the working draft.'}</p>}
        </div>
        {job?.error && !busy && <p role="alert">{job.error.message}</p>}
        {issue && <p role="alert">{issue}</p>}
        {pollIssue && <p role="alert">Couldn’t check storyboard status.</p>}
      </div>
      <div className="storyboard-actions">
        {(conflict || status.busy) && <Button variant="secondary" onClick={() => router.refresh()}>Refresh workspace</Button>}
        {pollIssue && <Button variant="secondary" onClick={() => setPollIssue(false)}>Check status</Button>}
        {pending ? <Button disabled={working} onClick={() => void generate()}>Check submission</Button>
          : <Button disabled={!ready || busy || conflict || working || Boolean(status.unavailable) || !status.hasBrief}
            onClick={() => void generate()}><Sparkles size={18} aria-hidden="true" /> {status.paidQuote ? 'Approve paid generation' : 'Generate storyboard'}</Button>}
      </div>
    </Card>
    {version && scene ? <div className="storyboard-grid">
      <Card className="storyboard-sequence">
        <h3>Storyboard sequence</h3>
        <ol>{version.content.scenes.map((item, index) => <li key={item.id}>
          <Button variant="secondary" aria-pressed={item.id === scene.id} onClick={() => selectScene(index)}>
            <strong>{index + 1}. {item.composition?.headline.join(' ') ?? item.purpose}</strong><span>{item.estimatedSeconds}s</span>
          </Button>
        </li>)}</ol>
      </Card>
      <Card className="storyboard-panel">
        <h3>Scene preview</h3><ScenePreview scene={scene} />
        <h4>Motion</h4>
        <ul>{scene.composition?.beats.map(beat => <li key={beat.id}>
          {beat.preset === 'trace' ? 'Trace connection' : beat.preset === 'activate' ? 'Activate subject' : 'Focus'} on “{beat.cue.phrase}”
        </li>)}</ul>
      </Card>
      <Card className="storyboard-panel">
        <h3>{scene.purpose}</h3>
        <h4>Narration script</h4>
        {scene.narration.map(block => <p key={block.id}>{block.text}</p>)}
        {version.warnings.length > 0 && <><h4>Planner notes</h4><ul>{version.warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul></>}
      </Card>
      <Card className="storyboard-apply">
        <div><h3>{version.content.title}</h3><p className="muted">{version.estimatedDurationSeconds}s estimated · {version.content.scenes.length} scenes{version.mode === 'fixture' ? ' · Offline fixture' : ''}</p>
          {draftStoryboard === version.id ? <p>{(adopted?.stale ?? status.stale) ? 'Applied · earlier Idea settings' : 'Applied to the working draft'}</p>
            : version.sourceDraftRevision !== draftRevision && <p>This version was generated from an earlier draft. Applying it keeps your current Idea settings.</p>}
        </div>
        <Button disabled={working || conflict || draftStoryboard === version.id} onClick={() => void apply(version)}>Apply storyboard</Button>
      </Card>
    </div> : <EmptyState icon={<Film aria-hidden="true" />} title="No storyboard yet" description="Generate a storyboard to review the narration, scene visuals and estimated timing." />}
    {history.data.length > 0 && <Card className="storyboard-history">
      <h3>Storyboard versions</h3>
      <ul>{history.data.map(item => <li key={item.id}><Button variant="secondary" aria-pressed={version?.id === item.id}
        disabled={working} onClick={() => void loadVersion(item.id)}>{item.title} · {item.estimatedDurationSeconds}s{draftStoryboard === item.id ? ' · Applied' : ''}</Button></li>)}</ul>
      {history.page.nextCursor && <Button variant="quiet" disabled={working} onClick={() => void moreHistory(history.page.nextCursor!)}>More versions</Button>}
    </Card>}
  </ProjectShell>;
}
