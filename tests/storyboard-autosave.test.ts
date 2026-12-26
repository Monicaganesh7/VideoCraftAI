import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftSchema } from '../src/contracts/plan.ts';
import type { EditablePlan, WorkingDraft } from '../src/projects/draft-model.ts';
import { createStoryboardAutosave } from '../web/projects/storyboard-autosave.ts';
import { ProjectRequestError } from '../web/projects/client.ts';
import { readFileSync } from 'node:fs';

const { ownerId, projectId, parentVersionId, versionId, ...content } = JSON.parse(
  readFileSync(new URL('../fixtures/water-atlas-p12.json', import.meta.url), 'utf8')
);
const original = draftSchema.parse(content);
const initial: WorkingDraft = {
  projectId: 'prj_editor', sourceStoryboardId: 'stb_original', revision: 2, contentHash: 'a'.repeat(64),
  updatedAt: '2026-12-26T00:00:00Z', stale: false, validation: { valid: true, issues: [] },
  config: { topic: original.input.topic, notes: '', script: '', audience: '', targetSeconds: 30,
    category: 'educational', voicePreset: 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal' },
  editablePlan: original
};
function edit(text: string) {
  const plan = structuredClone(original);
  plan.scenes[0].narration[0].text += text;
  return plan;
}
function checkpoint(revision: number, editablePlan: EditablePlan) {
  return { ...initial, revision, editablePlan, contentHash: String(revision).repeat(64) };
}

test('scene autosave serializes edits during a pending save and waits before navigation', async () => {
  const first = Promise.withResolvers<void>();
  const attempts: number[] = [];
  const controller = createStoryboardAutosave(initial, {
    read: async () => initial,
    async save(revision, plan) {
      attempts.push(revision);
      if (revision === 2) await first.promise;
      return checkpoint(revision + 1, plan);
    }
  }, () => {});
  controller.edit(edit(' First edit.'));
  const leaving = controller.flushBeforeLeaving();
  controller.edit(edit(' Final edit.'));
  assert.deepEqual(attempts, [2]);
  first.resolve();
  assert.equal(await leaving, true);
  assert.deepEqual(attempts, [2, 3]);
  assert.deepEqual(controller.snapshot().saved.editablePlan, edit(' Final edit.'));
  controller.dispose();
});

test('a lost response is reconciled by reading, and another source cannot receive the local edits', async () => {
  let saved = initial;
  let writes = 0;
  const controller = createStoryboardAutosave(initial, {
    read: async () => saved,
    async save(revision, plan) {
      writes++;
      if (revision !== saved.revision) throw new ProjectRequestError('REVISION_CONFLICT');
      saved = checkpoint(revision + 1, plan);
      throw new ProjectRequestError('CONNECTION', true);
    }
  }, () => {});
  controller.edit(edit(' Saved remotely.'));
  assert.equal(await controller.flushBeforeLeaving(), false);
  await controller.recover();
  assert.equal(controller.snapshot().status, 'saved');
  assert.equal(writes, 1);
  saved = { ...checkpoint(4, original), sourceStoryboardId: 'stb_other' };
  controller.edit(edit(' My copy.'));
  assert.equal(await controller.flushBeforeLeaving(), false);
  await controller.recover();
  controller.resolve(true);
  assert.equal(controller.snapshot().status, 'conflict');
  assert.deepEqual(controller.snapshot().local, edit(' My copy.'));
  controller.resolve(false);
  assert.equal(controller.snapshot().saved.sourceStoryboardId, 'stb_other');
  controller.dispose();
});
