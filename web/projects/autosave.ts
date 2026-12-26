import { z } from 'zod';
import {
  comparableConfig, configSchema, draftCheckpoint, draftFields, draftPath, localDraftConfig,
  type DraftCheckpoint, type DraftConfig, type DraftPatch
} from '../../src/projects/draft-model.ts';
import { ProjectRequestError, requestProject } from './client.ts';

const draftResponse = z.object({ data: draftCheckpoint });
export type DraftTransport = { read: () => Promise<DraftCheckpoint>; save: (patch: DraftPatch & {
  changes: { config: Partial<DraftConfig> }
}) => Promise<DraftCheckpoint> };
export function draftTransport(projectId: string): DraftTransport {
  async function request(options?: RequestInit) {
    const { data } = await requestProject(draftPath(projectId), draftResponse, options);
    if (data.projectId !== projectId) throw new ProjectRequestError('CONNECTION', true);
    return data;
  }
  return {
    read: () => request(),
    save: patch => request({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
  };
}

export const draftRecovery = z.object({ saved: draftCheckpoint, local: localDraftConfig, attempted: configSchema.optional() }).strict();
export type DraftRecovery = z.infer<typeof draftRecovery>;
type Status = 'saved' | 'dirty' | 'saving' | 'failed' | 'conflict';
export type AutosaveState = DraftRecovery & {
  status: Status; error?: string; fieldErrors?: Partial<Record<keyof DraftConfig, string>>; remote?: DraftCheckpoint; checking?: boolean;
};

export function ideaChanges(base: DraftConfig, local: DraftConfig) {
  const previous = comparableConfig(base);
  const next = comparableConfig(local);
  return Object.fromEntries(draftFields.filter(field => previous[field] !== next[field])
    .map(field => [field, next[field]])) as Partial<DraftConfig>;
}
const sameIdea = (left: DraftConfig, right: DraftConfig) => !Object.keys(ideaChanges(left, right)).length;
const failureCode = (error: unknown) => error instanceof ProjectRequestError ? error.code : 'CONNECTION';

export function createIdeaAutosave(initial: DraftCheckpoint, transport: DraftTransport,
  onChange: (state: AutosaveState) => void, recovery?: DraftRecovery, delay = 1000) {
  let state: AutosaveState = recovery && recovery.saved.projectId === initial.projectId
    ? { ...recovery, status: 'dirty' }
    : { saved: initial, local: initial.config, status: 'saved' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> | undefined;
  let disposed = false;
  const snapshot = () => ({ ...state });
  const emit = () => { if (!disposed) onChange(snapshot()); };
  const clearTimer = () => clearTimeout(timer);

  function schedule() {
    clearTimer();
    if (!disposed && state.status === 'dirty') timer = setTimeout(() => { void flush(); }, delay);
  }

  function accept(remote: DraftCheckpoint) {
    state = { saved: remote, local: state.local, status: sameIdea(state.local, remote.config) ? 'saved' : 'dirty' };
  }

  function reconcile(remote: DraftCheckpoint) {
    if (remote.revision === state.saved.revision) {
      state = { ...state, saved: remote, remote: undefined, error: undefined, fieldErrors: undefined,
        status: state.attempted || !sameIdea(state.local, remote.config) ? 'dirty' : 'saved' };
    } else if (sameIdea(state.local, remote.config) || (state.attempted && sameIdea(state.attempted, remote.config))) {
      accept(remote);
    } else {
      state = { ...state, status: 'conflict', remote, error: 'REVISION_CONFLICT' };
    }
  }

  function flush(write = transport.save): Promise<void> {
    clearTimer();
    if (saving) return saving;
    if (disposed || state.checking || state.status !== 'dirty') return Promise.resolve();
    const checked = configSchema.safeParse(comparableConfig(state.local));
    if (!checked.success) {
      const fieldErrors = Object.fromEntries(checked.error.issues.map(issue => [issue.path[0], issue.message]));
      state = { ...state, status: 'failed', error: 'VALIDATION_FAILED', fieldErrors };
      emit();
      return Promise.resolve();
    }
    const local = checked.data;
    // If typing reverted to the last acknowledged values during a lost
    // response, resolve the outstanding write before claiming everything saved.
    const sent = sameIdea(local, state.saved.config) && state.attempted ? state.attempted : local;
    const config = ideaChanges(state.saved.config, sent);
    if (!Object.keys(config).length) {
      accept(state.saved);
      emit();
      return Promise.resolve();
    }
    const patch = { expectedRevision: state.saved.revision, changes: { config } };
    state = { ...state, status: 'saving', attempted: sent, error: undefined, fieldErrors: undefined };
    saving = Promise.resolve().then(() => write(patch)).then(saved => {
      if (!disposed) accept(saved);
    }).catch((cause: unknown) => {
      if (disposed) return;
      const error = failureCode(cause);
      state = { ...state, status: error === 'REVISION_CONFLICT' ? 'conflict' : 'failed', error,
        attempted: cause instanceof ProjectRequestError && !cause.uncertain && error !== 'REVISION_CONFLICT'
          ? undefined : state.attempted };
    }).finally(() => {
      saving = undefined;
      emit();
      schedule();
    });
    emit();
    return saving;
  }

  if (recovery && recovery.saved.projectId === initial.projectId) reconcile(initial);
  schedule();

  return {
    snapshot,
    async selectIdea(topic: string, write: (revision: number) => Promise<DraftCheckpoint>) {
      if (disposed || saving || state.checking || state.status !== 'saved') return false;
      if (state.saved.config.topic === topic) return true;
      state = { ...state, local: { ...state.local, topic }, status: 'dirty' };
      await flush(patch => write(patch.expectedRevision));
      const result = snapshot();
      if (!disposed && result.status === 'failed' && !result.attempted) {
        // A definite selection rejection must not become a normal P07 save.
        state = { ...state, local: { ...state.local, topic: state.local.topic === topic ? state.saved.config.topic : state.local.topic } };
        accept(state.saved); emit(); schedule();
      }
      return !disposed && (result.status === 'saved' || result.status === 'dirty');
    },
    edit(changes: Partial<DraftConfig>) {
      if (disposed) return;
      state = { ...state, local: { ...state.local, ...changes }, fieldErrors: undefined };
      if (!saving && !state.checking && (state.status === 'saved' || state.status === 'dirty' || state.error === 'VALIDATION_FAILED')) {
        state = { ...state, error: undefined,
          status: !state.attempted && sameIdea(state.local, state.saved.config) ? 'saved' : 'dirty' };
      }
      emit();
      schedule();
    },
    flush: () => flush(),
    async flushBeforeLeaving() {
      while (!disposed && (state.status === 'dirty' || state.status === 'saving')) await flush();
      return !disposed && state.status === 'saved';
    },
    async recover() {
      if (disposed || saving || state.checking || (state.status !== 'failed' && state.status !== 'conflict')) return;
      clearTimer();
      state = { ...state, checking: true };
      emit();
      try {
        const remote = await transport.read();
        if (!disposed) reconcile(remote);
      } catch (error) {
        if (!disposed) state = { ...state, error: failureCode(error) };
      } finally {
        state = { ...state, checking: false };
        emit();
        schedule();
      }
    },
    resolve(choice: 'keep-local' | 'use-remote') {
      if (disposed || state.checking || state.status !== 'conflict' || !state.remote) return;
      const remote = state.remote;
      // Retain unrelated settings from the newer version.
      const local = choice === 'use-remote' ? remote.config : { ...remote.config, ...ideaChanges(state.saved.config, state.local) };
      state = { ...state, local };
      accept(remote);
      emit();
      schedule();
    },
    dispose() {
      disposed = true;
      clearTimer();
    }
  };
}
