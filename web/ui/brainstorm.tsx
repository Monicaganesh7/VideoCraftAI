'use client';

import { useEffect, useRef, useState } from 'react';
import { Lightbulb, Send, Sparkles } from 'lucide-react';
import { z } from 'zod';
import { acceptedIdeas, brainstormJobView, brainstormRequest, messageView, type MessageView, type BrainstormJobView, type Suggestion } from '../../src/ideas/model';
import { requestProject, ProjectRequestError, redirectProjectAccess } from '../projects/client';
import { brainstormRecoveryKey } from '../projects/recovery-storage';
import { Button, Card } from './primitives';

const pageSchema = z.object({ data: z.array(messageView), page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }), assistantAvailable: z.boolean() });
const pendingSchema = z.object({ key: z.string().uuid(), body: brainstormRequest });
type Pending = z.infer<typeof pendingSchema>;
const active = (job: BrainstormJobView) => job.state === 'queued' || job.state === 'running';
const errors: Record<string, string> = {
  AI_NOT_CONFIGURED: 'Brainstorming is unavailable until the operator configures and authorizes a provider.', IDEA_SETUP_REQUIRED: 'The assistant needs operator setup.',
  RATE_LIMITED: 'The request limit has been reached. Try again after the limit resets.', PROJECT_BUSY: 'Another content request is running. Check its status.',
  REVISION_CONFLICT: 'Your draft changed. Save or resolve the draft before requesting ideas.', VALIDATION_FAILED: 'Enter a request between 1 and 2,000 characters.',
  CONNECTION: 'The request outcome could not be confirmed. Check the same request to recover it.', NOT_FOUND: 'This project is no longer available.'
};

export function Brainstorm({ projectId, conversationId, ownerId, canApply, saveDraft, apply, topic, activeJobId }: {
  projectId: string; conversationId: string; ownerId: string; canApply: boolean; topic: string;
  saveDraft: () => Promise<number | null>; apply: (jobId: string, idea: Suggestion) => Promise<boolean>;
  activeJobId: string | null;
}) {
  const [prompt, setPrompt] = useState(''), [messages, setMessages] = useState<MessageView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null), [loading, setLoading] = useState(true);
  const [job, setJob] = useState<BrainstormJobView | null>(null), [jobId, setJobId] = useState(activeJobId ?? '');
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false), [pending, setPending] = useState<Pending | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [candidate, setCandidate] = useState<{ jobId: string; idea: Suggestion } | null>(null);
  const mounted = useRef(false), inFlight = useRef(false);
  const messageList = useRef<HTMLDivElement>(null);
  const storageKey = brainstormRecoveryKey(ownerId, projectId);
  const base = `/api/projects/${encodeURIComponent(projectId)}`;
  const messagePath = `${base}/messages?conversationId=${encodeURIComponent(conversationId)}&limit=50`;
  const showError = (cause: unknown) => {
    if (!redirectProjectAccess(cause)) setError(cause instanceof ProjectRequestError ? cause.code : 'CONNECTION');
  };
  function remember(value: Pending | null) {
    setPending(value);
    try { if (value) sessionStorage.setItem(storageKey, JSON.stringify(value)); else sessionStorage.removeItem(storageKey); } catch { /* Optional recovery. */ }
  }
  async function load(position?: string) {
    setLoading(true);
    try {
      const result = await requestProject(messagePath + (position ? '&cursor=' + encodeURIComponent(position) : ''), pageSchema);
      if (!mounted.current) return;
      setMessages(current => position ? [...new Map([...current, ...result.data].map(message => [message.id, message])).values()] : result.data);
      setNextCursor(result.page.nextCursor);
      setAvailable(result.assistantAvailable);
      const running = result.data.find(message => message.job && active(message.job))?.job;
      if (running) { setJob(running); setJobId(running.id); }
    } catch (cause) { if (mounted.current) showError(cause); }
    finally { if (mounted.current) setLoading(false); }
  }
  useEffect(() => {
    mounted.current = true;
    try {
      const result = pendingSchema.safeParse(JSON.parse(sessionStorage.getItem(storageKey) ?? 'null'));
      if (result.success) { setPending(result.data); setPrompt(result.data.body.prompt); }
    } catch { /* Recovery is optional. */ }
    void load();
    return () => { mounted.current = false; };
  }, [messagePath, storageKey]);

  useEffect(() => {
    if (!jobId) return;
    let alive = true, timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let wait = document.visibilityState === 'visible' ? 2000 : 10000;
      try {
        const { data } = await requestProject(`/api/jobs/${encodeURIComponent(jobId)}`, z.object({ data: brainstormJobView }));
        if (!alive) return;
        setError('');
        setJob(data);
        if (!active(data)) { setJobId(''); await load(); return; }
      } catch (cause) {
        if (alive) showError(cause);
        if (cause instanceof ProjectRequestError && cause.code === 'RATE_LIMITED') wait = Math.max(wait, (cause.retryAfter ?? 60) * 1000);
      }
      if (alive) timer = setTimeout(poll, wait);
    }
    void poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [jobId]);
  useEffect(() => { if (messageList.current) messageList.current.scrollTop = messageList.current.scrollHeight; }, [messages.length, job?.state]);

  async function send() {
    if (inFlight.current || jobId) return;
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    let attempt = pending;
    try {
      if (!attempt) {
        const revision = await saveDraft();
        if (revision === null) { setError('REVISION_CONFLICT'); return; }
        const checked = brainstormRequest.safeParse({ expectedDraftRevision: revision, prompt });
        if (!checked.success) { setError('VALIDATION_FAILED'); return; }
        attempt = { key: crypto.randomUUID(), body: checked.data }; remember(attempt);
      }
      const { data } = await requestProject(base + '/brainstorm', z.object({ data: acceptedIdeas }), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attempt.key }, body: JSON.stringify(attempt.body)
      });
      if (!mounted.current) return;
      remember(null); setPrompt(''); setJob(null); setJobId(data.jobId); await load();
    } catch (cause) {
      if (!mounted.current) return;
      if (cause instanceof ProjectRequestError && (!cause.uncertain || ['AI_NOT_CONFIGURED', 'IDEA_SETUP_REQUIRED'].includes(cause.code))) remember(null);
      showError(cause);
    } finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  }
  const displayed = new Map<string, BrainstormJobView>();
  for (const message of messages) if (message.job) displayed.set(message.job.id, message.job);
  if (job) displayed.set(job.id, job);
  const waiting = Boolean(jobId) || busy;
  function ideasFor(entry: BrainstormJobView) {
    return entry.result?.suggestions.map((idea, index) => <article className="brainstorm-suggestion" key={idea.id}>
      <h3>{index + 1}. {idea.topic}</h3><p><strong>Hook</strong> {idea.hook}</p><p><strong>Angle</strong> {idea.angle}</p><p><strong>Takeaway</strong> {idea.takeaway}</p>
      <Button variant="secondary" disabled={!canApply || busy} onClick={() => setCandidate({ jobId: entry.id, idea })}>Use this idea</Button>
    </article>);
  }
  return <Card className="assistant-card brainstorm-panel"><div className="section-title"><Sparkles size={20} aria-hidden="true" /><h2>Creative assistant</h2></div>
    <p>Explore hooks, creative angles and storytelling ideas. Current trends aren’t verified by the assistant.</p>
    {loading && !messages.length && <p role="status">Loading conversation…</p>}
    {!loading && !messages.length && !error && <div className="assistant-empty"><Lightbulb size={32} aria-hidden="true" /><h3>Start with an idea</h3><p>Ask for a hook, an analogy or a fresh approach to a topic.</p></div>}
    {!loading && !available && !error && <p role="status">Brainstorming is currently unavailable. Your saved conversation and Idea settings remain accessible.</p>}
    <div ref={messageList} className="brainstorm-messages" aria-label="Conversation">
      {messages.map(message => {
        const entry = message.jobId ? displayed.get(message.jobId) : undefined;
        return message.role === 'user' ? <div key={message.id} className="brainstorm-user"><p>{message.text}</p>
          {entry && ['failed', 'needs_input', 'cancelled'].includes(entry.state) && <p role="status">{entry.error?.message ?? 'Assistant unavailable.'}</p>}</div>
          : <div key={message.id} className="brainstorm-reply">{entry?.mode === 'fixture' && <small>Offline fixture · example suggestions</small>}
            {entry?.result ? ideasFor(entry) : <p>{message.text}</p>}</div>;
      })}
      {job?.result && !messages.some(message => message.role === 'assistant' && message.jobId === job.id) && <div className="brainstorm-reply">{job.mode === 'fixture' && <small>Offline fixture · example suggestions</small>}{ideasFor(job)}</div>}
      {nextCursor && <Button variant="quiet" disabled={loading} onClick={() => void load(nextCursor)}>Load more messages</Button>}
    </div>
    {waiting && <p role="status">{busy ? 'Submitting your request…' : 'Shaping storytelling hooks and angles…'}</p>}
    {error && <div className="idea-save-problem"><p role="alert">{errors[error] ?? 'The assistant is temporarily unavailable. Your draft is saved.'}</p>
      {!pending && <Button variant="secondary" disabled={loading} onClick={() => { setError(''); void load(); }}>Refresh conversation</Button>}</div>}
    {candidate && <section className="idea-conflict" aria-label="Review suggested topic"><h3>Replace the current topic?</h3>
      <p><strong>Current topic</strong> {topic || '(empty)'}</p><p><strong>Suggested topic</strong> {candidate.idea.topic}</p>
      <div className="idea-conflict-actions"><Button disabled={!canApply || busy} onClick={async () => {
        setBusy(true); try { if (await apply(candidate.jobId, candidate.idea)) { setCandidate(null); setNotice('Idea saved to your topic.'); }
          else setNotice('The topic could not be saved. Review your draft before trying again.'); } finally { setBusy(false); }
      }}>Apply topic</Button><Button variant="quiet" onClick={() => setCandidate(null)}>Cancel</Button></div></section>}
    <form className="brainstorm-input" onSubmit={event => { event.preventDefault(); void send(); }}>
      <label htmlFor="brainstorm-prompt">Ask the creative assistant</label><textarea id="brainstorm-prompt" className="input" rows={3} value={prompt} disabled={waiting || !!pending}
        onChange={event => setPrompt(event.currentTarget.value)} placeholder="Suggest a hook, analogy or pacing tip…" />
      <Button type="submit" disabled={waiting || (!pending && (!available || !brainstormRequest.shape.prompt.safeParse(prompt).success))}><Send size={16} aria-hidden="true" /> {pending ? 'Check request' : 'Send message'}</Button>
    </form><p role="status">{notice}</p>
  </Card>;
}
