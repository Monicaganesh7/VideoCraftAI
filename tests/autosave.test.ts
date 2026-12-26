import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DraftCheckpoint, DraftPatch } from '../src/projects/draft-model.ts';
import { createIdeaAutosave } from '../web/projects/autosave.ts';
import { ProjectRequestError } from '../web/projects/client.ts';

const initial: DraftCheckpoint = {
  projectId: 'prj_autosave', revision: 1, updatedAt: '2026-12-21T00:00:00.000Z',
  config: { topic: '', notes: '', script: '', audience: '', category: 'educational', targetSeconds: 30,
    voicePreset: 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal' }
};
function apply(saved: DraftCheckpoint, patch: DraftPatch): DraftCheckpoint {
  assert.equal(patch.expectedRevision, saved.revision);
  return { ...saved, revision: saved.revision + 1, config: { ...saved.config, ...patch.changes.config } };
}

test('autosave coalesces typing and waits for the acknowledged revision before saving in-flight edits', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = Promise.withResolvers<void>();
  const attempts: DraftPatch[] = [];
  let saved = initial;
  const autosave = createIdeaAutosave(initial, {
    read: async () => saved,
    save: async patch => {
      attempts.push(patch);
      if (attempts.length === 1) await first.promise;
      return saved = apply(saved, patch);
    }
  }, () => {});
  try {
    autosave.edit({ topic: 'One' });
    t.mock.timers.tick(700);
    autosave.edit({ topic: 'One final' });
    t.mock.timers.tick(999);
    assert.equal(attempts.length, 0);
    t.mock.timers.tick(1);
    await Promise.resolve();
    assert.equal(autosave.snapshot().status, 'saving');
    assert.deepEqual(attempts[0].changes.config, { topic: 'One final' });
    autosave.edit({ audience: 'Students' });
    const leaving = autosave.flushBeforeLeaving();
    assert.equal(attempts.length, 1);
    first.resolve();
    assert.equal(await leaving, true);
    assert.deepEqual(attempts.map(patch => patch.expectedRevision), [1, 2]);
    assert.deepEqual(attempts[1].changes.config, { audience: 'Students' });
  } finally { autosave.dispose(); }
});

test('an ambiguous accepted write is reconciled by reading before the next save', async () => {
  let saved = initial;
  const attempts: DraftPatch[] = [];
  const autosave = createIdeaAutosave(initial, {
    read: async () => saved,
    save: async patch => {
      attempts.push(patch);
      saved = apply(saved, patch);
      if (attempts.length === 1) throw new ProjectRequestError('CONNECTION', true);
      return saved;
    }
  }, () => {});
  try {
    autosave.edit({ topic: 'Committed' });
    await autosave.flush();
    assert.equal(autosave.snapshot().status, 'failed');
    autosave.edit({ notes: 'Newer typing' });
    await autosave.recover();
    assert.equal(autosave.snapshot().saved.revision, 2);
    assert.deepEqual(autosave.snapshot().local.notes, 'Newer typing');
    assert.equal(await autosave.flushBeforeLeaving(), true);
    assert.deepEqual(attempts[1], { expectedRevision: 2, changes: { config: { notes: 'Newer typing' } } });
  } finally { autosave.dispose(); }
});

test('a reverted edit still resolves the pending write before reporting the original text saved', async () => {
  let saved = initial;
  const attempts: DraftPatch[] = [];
  const autosave = createIdeaAutosave(initial, {
    read: async () => saved,
    save: async patch => {
      attempts.push(patch);
      if (attempts.length === 1) throw new ProjectRequestError('CONNECTION', true);
      return saved = apply(saved, patch);
    }
  }, () => {});
  try {
    autosave.edit({ topic: 'Pending' });
    await autosave.flush();
    autosave.edit({ topic: '' });
    await autosave.recover();
    assert.equal(await autosave.flushBeforeLeaving(), true);
    assert.equal(attempts[1].changes.config?.topic, 'Pending');
    assert.equal(attempts[2].expectedRevision, 2);
    assert.equal(attempts[2].changes.config?.topic, '');
    assert.equal(saved.config.topic, '');
  } finally { autosave.dispose(); }
});

test('conflict recovery restores unsent input and changes only the locally edited fields', async () => {
  let saved: DraftCheckpoint = { ...initial, revision: 2, config: { ...initial.config, topic: 'Other tab', theme: 'dark' } };
  const attempts: DraftPatch[] = [];
  const transport = {
    read: async () => saved,
    save: async (patch: DraftPatch) => {
      attempts.push(patch);
      if (patch.expectedRevision !== saved.revision) throw new ProjectRequestError('REVISION_CONFLICT');
      return saved = apply(saved, patch);
    }
  };
  const autosave = createIdeaAutosave(initial, transport, () => {});
  try {
    autosave.edit({ topic: 'My input' });
    await autosave.flush();
    assert.equal(autosave.snapshot().status, 'conflict');
    assert.equal(await autosave.flushBeforeLeaving(), false);
    const { local } = autosave.snapshot();
    const recovered = createIdeaAutosave(saved, transport, () => {}, { saved: initial, local });
    try {
      assert.equal(recovered.snapshot().status, 'conflict');
      assert.equal(recovered.snapshot().local.topic, 'My input');
      recovered.resolve('keep-local');
      assert.equal(await recovered.flushBeforeLeaving(), true);
      assert.deepEqual(attempts.at(-1), { expectedRevision: 2, changes: { config: { topic: 'My input' } } });
      assert.equal(saved.config.theme, 'dark');
    } finally { recovered.dispose(); }
  } finally { autosave.dispose(); }
});

test('invalid text remains editable and keeps navigation from treating it as saved', async () => {
  let writes = 0;
  const autosave = createIdeaAutosave(initial, {
    read: async () => initial,
    save: async patch => { writes++; return apply(initial, patch); }
  }, () => {});
  try {
    const notes = 'x'.repeat(11000);
    const script = 'y'.repeat(9001);
    autosave.edit({ notes, script });
    assert.equal(await autosave.flushBeforeLeaving(), false);
    assert.equal(autosave.snapshot().status, 'failed');
    assert.match(autosave.snapshot().fieldErrors?.script ?? '', /20,000/);
    assert.equal(writes, 0);
    assert.equal(autosave.snapshot().local.script, script);
    autosave.edit({ script: '' });
    assert.equal(await autosave.flushBeforeLeaving(), true);
    assert.equal(writes, 1);
  } finally { autosave.dispose(); }
});

test('explicit suggestion selection serializes with autosave and a definite rejection retains the original topic', async () => {
  let saved = initial;
  const attempts: DraftPatch[] = [];
  const autosave = createIdeaAutosave(initial, {
    read: async () => saved,
    save: async patch => { attempts.push(patch); return saved = apply(saved, patch); }
  }, () => {});
  try {
    assert.equal(await autosave.selectIdea('Rejected candidate', async () => { throw new ProjectRequestError('NOT_FOUND'); }), false);
    assert.equal(autosave.snapshot().local.topic, '');
    assert.equal(autosave.snapshot().status, 'saved');
    const selection = Promise.withResolvers<void>();
    const selected = autosave.selectIdea('Selected topic', async revision => {
      await selection.promise;
      return saved = apply(saved, { expectedRevision: revision, changes: { config: { topic: 'Selected topic' } } });
    });
    autosave.edit({ notes: 'New typing during selection' });
    selection.resolve();
    assert.equal(await selected, true);
    assert.equal(await autosave.flushBeforeLeaving(), true);
    assert.deepEqual(attempts, [{ expectedRevision: 2, changes: { config: { notes: 'New typing during selection' } } }]);
    assert.equal(saved.config.topic, 'Selected topic');
  } finally { autosave.dispose(); }
});
