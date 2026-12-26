import 'server-only';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import type { ClientSession } from 'mongodb';
import { readProjectDraft, replaceProjectDraft } from '../db/repositories.ts';
import { BSON } from 'mongodb';
import { recordLimit, toEngineInput, type DraftRecord } from '../db/records.ts';
import { sceneSchema, workingPlanSchema, type Scene } from '../contracts/plan.ts';
import { pacingIssues } from '../storyboards/planner.ts';
import { HttpFailure } from '../http/request.ts';
import { key } from '../pipeline/hash.ts';
import { configSchema, draftPath, type DraftPatch, type EditablePlan } from './draft-model.ts';
import { projectNotFound } from './service.ts';

export function draftView(draft: DraftRecord) {
  return {
    projectId: draft.projectId, revision: draft.revision, config: draft.config, editablePlan: draft.editablePlan,
    sourceStoryboardId: draft.sourceStoryboardId ?? null, contentHash: draft.contentHash, stale: draft.stale,
    validation: draft.validation, updatedAt: draft.updatedAt.toISOString()
  };
}

export async function getIdeaDraft(connection: DatabaseConnection, owner: string, id: string) {
  const draft = await readProjectDraft(connection, owner, id);
  if (!draft) throw projectNotFound();
  return draftView(draft);
}

// Only editable fields are excluded from this comparison. In particular, a
// text edit cannot change the underlying asset, topology or source evidence.
function structure(scene: Scene) {
  const { narration, visual, composition, ...fixed } = scene;
  return {
    ...fixed, narration: narration.map(block => block.id),
    visual: { ...visual, objects: visual.objects.map(object => {
      if (object.kind === 'label' || object.kind === 'connector') {
        const { text, ...identity } = object;
        return identity;
      }
      if (object.kind === 'semantic') {
        const { label, color, displayText, ...identity } = object;
        return identity;
      }
      return object;
    }) },
    composition: composition && { arrangement: composition.arrangement ?? null, beats: composition.beats.map(beat => beat.id) }
  };
}

function checkEdit(previous: EditablePlan | null, plan: EditablePlan) {
  const fail = () => new HttpFailure(422, 'VALIDATION_FAILED', 'Edit existing scenes in the applied storyboard.');
  if (!previous || !workingPlanSchema.safeParse(plan).success) throw fail();
  const { scenes, ...metadata } = plan;
  const { scenes: saved, ...original } = previous;
  if (key(metadata) !== key(original)) throw fail();
  for (const scene of scenes) {
    const source = saved.find(item => item.id === scene.id);
    if (!source || key(structure(scene)) !== key(structure(source))) throw fail();
  }
}

function validateWorkingCopy(plan: EditablePlan | null, stale: boolean): DraftRecord['validation'] {
  if (!plan) return { valid: false, issues: [] };
  const issues: DraftRecord['validation']['issues'] = [];
  if (stale) issues.push({ path: 'editablePlan', code: 'STALE_PLAN', message: 'Review the storyboard after changing the idea settings.' });
  for (const [index, scene] of plan.scenes.entries()) {
    if (!sceneSchema.safeParse(scene).success) issues.push({
      path: 'editablePlan.scenes.' + index, code: 'UNRESOLVED_CUE',
      message: `Scene ${index + 1} needs an exact cue phrase and occurrence from its narration.`
    });
  }
  for (const issue of pacingIssues(plan)) {
    const path = 'editablePlan.' + issue.path;
    if (!issues.some(item => item.code === 'UNRESOLVED_CUE' && item.path === path))
      issues.push({ path, code: 'STORYBOARD_PACING', message: issue.message });
  }
  return { valid: issues.length === 0, issues };
}

export function saveIdeaDraft(connection: DatabaseConnection, owner: string, id: string, patch: DraftPatch, transaction?: ClientSession) {
  const updatedAt = new Date();
  async function save(session: ClientSession) {
    const current = await readProjectDraft(connection, owner, id, session);
    if (!current) throw projectNotFound();
    const conflict = () => new HttpFailure(409, 'REVISION_CONFLICT', 'This draft changed. Reload the saved version.', {
      currentRevision: current.revision, reloadUrl: draftPath(id)
    });
    if (current.revision !== patch.expectedRevision) throw conflict();
    const result = configSchema.safeParse({ ...current.config, ...patch.changes.config });
    if (!result.success) throw new HttpFailure(422, 'VALIDATION_FAILED', 'Review the draft fields.', {
      fieldErrors: result.error.issues.map(issue => ({ path: 'config.' + issue.path.join('.'), code: issue.code, message: issue.message }))
    });
    const config = result.data;
    const edit = patch.changes.editablePlan;
    const editablePlan = edit === undefined ? current.editablePlan : edit;
    if (edit) checkEdit(current.editablePlan, edit);
    const contentHash = key({ config, editablePlan });
    if (contentHash === current.contentHash) return draftView(current);
    if (current.revision === 2147483647) throw conflict();
    let stale = true;
    if (editablePlan && (config.topic.trim() || config.script.trim())) {
      try { stale = key(toEngineInput(config)) !== key(editablePlan.input); }
      catch { /* The saved Idea may exceed the engine's narrower input limits. */ }
    }
    const next: DraftRecord = {
      ...current, config, editablePlan, contentHash, revision: current.revision + 1, updatedAt, stale,
      validation: validateWorkingCopy(editablePlan, stale)
    };
    if (!editablePlan) delete next.sourceStoryboardId;
    if (BSON.calculateObjectSize(next) > recordLimit)
      throw new HttpFailure(413, 'PAYLOAD_TOO_LARGE', 'The combined draft and storyboard are too large.');
    if (!await replaceProjectDraft(connection, owner, id, patch.expectedRevision, next, session)) throw conflict();
    return draftView(next);
  }
  return transaction ? save(transaction) : inTransaction(connection.client, save);
}
