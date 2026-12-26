import { z } from 'zod';
import { workingPlanSchema } from '../../src/contracts/plan.ts';
import { draftPath, workingDraft, type EditablePlan, type WorkingDraft } from '../../src/projects/draft-model.ts';
import { ProjectRequestError, requestProject } from './client.ts';

const response = z.object({ data: workingDraft });
export function storyboardTransport(id: string) {
  async function request(options?: RequestInit) {
    const { data } = await requestProject(draftPath(id), response, options);
    if (data.projectId !== id) throw new ProjectRequestError('CONNECTION', true);
    return data;
  }
  return {
    read: () => request(),
    save: (expectedRevision: number, editablePlan: EditablePlan) => request({
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision, changes: { editablePlan } })
    })
  };
}

export const storyboardRecovery = z.object({
  saved: workingDraft, local: workingPlanSchema, attempted: workingPlanSchema.optional()
}).strict();
export type StoryboardRecovery = z.infer<typeof storyboardRecovery>;
export type EditorState = {
  saved: WorkingDraft;
  local: EditablePlan | null;
  attempted?: EditablePlan;
  remote?: WorkingDraft;
  status: 'saved' | 'dirty' | 'saving' | 'failed' | 'conflict';
  error?: string;
  checking?: boolean;
};

const same = (a: EditablePlan | null, b: EditablePlan | null) => JSON.stringify(a) === JSON.stringify(b);
const clean = (saved: WorkingDraft): EditorState => ({ saved, local: saved.editablePlan, status: 'saved' });

export function createStoryboardAutosave(initial: WorkingDraft, transport: ReturnType<typeof storyboardTransport>,
  publish: (state: EditorState) => void, recovery?: StoryboardRecovery, delay = 1000) {
  let state = clean(initial);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> | undefined;
  let disposed = false;
  function emit() {
    clearTimeout(timer);
    if (disposed) return;
    publish(state);
    if (state.status === 'dirty') timer = setTimeout(() => void flush(), delay);
  }
  function accept(saved: WorkingDraft, local = state.local) {
    state = same(local, saved.editablePlan) ? clean(saved) : { saved, local, status: 'dirty' };
  }
  function reconcile(remote: WorkingDraft) {
    if (remote.revision === state.saved.revision && remote.contentHash === state.saved.contentHash) {
      state = { ...state, saved: remote, error: undefined, checking: false, status: 'dirty' };
    } else if (remote.sourceStoryboardId === state.saved.sourceStoryboardId &&
      (same(remote.editablePlan, state.local) || (state.attempted && same(remote.editablePlan, state.attempted)))) {
      accept(remote);
    } else {
      state = { ...state, remote, checking: false, status: 'conflict', error: 'REVISION_CONFLICT' };
    }
  }
  function flush() {
    clearTimeout(timer);
    if (saving) return saving;
    if (disposed || state.status !== 'dirty' || !state.local) return Promise.resolve();
    const checked = workingPlanSchema.safeParse(state.local);
    if (!checked.success) {
      state = { ...state, status: 'failed', error: 'INVALID_SCENE' };
      emit();
      return Promise.resolve();
    }
    const local = state.local;
    const sent = same(checked.data, state.saved.editablePlan) && state.attempted ? state.attempted : checked.data;
    const revision = state.saved.revision;
    state = { ...state, status: 'saving', attempted: sent, error: undefined };
    saving = transport.save(revision, sent).then(saved => {
      if (disposed) return;
      if (saved.sourceStoryboardId !== state.saved.sourceStoryboardId || !same(saved.editablePlan, sent))
        throw new ProjectRequestError('CONNECTION', true);
      accept(saved, state.local === local ? checked.data : state.local);
    }).catch((cause: unknown) => {
      if (disposed) return;
      const error = cause instanceof ProjectRequestError ? cause.code : 'CONNECTION';
      state = { ...state, error, status: error === 'REVISION_CONFLICT' ? 'conflict' : 'failed',
        attempted: cause instanceof ProjectRequestError && !cause.uncertain && error !== 'REVISION_CONFLICT'
          ? undefined : state.attempted };
    }).finally(() => { saving = undefined; emit(); });
    emit();
    return saving;
  }
  if (recovery && recovery.saved.projectId === initial.projectId) {
    state = { ...recovery, status: 'dirty' };
    reconcile(initial);
  }
  emit();
  return {
    snapshot: () => state,
    replace(saved: WorkingDraft) {
      if (state.status !== 'saved' || saved.revision < state.saved.revision) return;
      state = clean(saved);
      emit();
    },
    edit(local: EditablePlan) {
      if (disposed || state.checking || state.status === 'conflict') return;
      state = { ...state, local };
      if (!saving && (!state.attempted || state.status !== 'failed')) {
        state = { ...state, error: undefined, status: !state.attempted && same(local, state.saved.editablePlan) ? 'saved' : 'dirty' };
      }
      emit();
    },
    async flushBeforeLeaving() {
      while (!disposed && (state.status === 'dirty' || state.status === 'saving')) await flush();
      return !disposed && state.status === 'saved';
    },
    async recover() {
      if (disposed || saving || state.checking || !state.error) return;
      state = { ...state, checking: true };
      emit();
      try {
        const remote = await transport.read();
        if (!disposed) reconcile(remote);
      } catch {
        state = { ...state, checking: false, error: 'CONNECTION' };
      }
      emit();
    },
    resolve(keepLocal: boolean) {
      if (!state.remote || state.checking) return;
      if (!keepLocal) state = clean(state.remote);
      else if (state.remote.sourceStoryboardId === state.saved.sourceStoryboardId && state.remote.editablePlan)
        accept(state.remote);
      emit();
    },
    dispose() { disposed = true; clearTimeout(timer); }
  };
}
