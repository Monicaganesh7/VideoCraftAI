import 'server-only';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import type { ClientSession } from 'mongodb';
import { readProjectDraft, replaceProjectDraft } from '../db/repositories.ts';
import type { DraftRecord } from '../db/records.ts';
import { HttpFailure } from '../http/request.ts';
import { key } from '../pipeline/hash.ts';
import { configSchema, draftPath, type DraftPatch } from './draft-model.ts';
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
    const contentHash = key({ config, editablePlan: current.editablePlan });
    if (contentHash === current.contentHash) return draftView(current);
    if (current.revision === 2147483647) throw conflict();
    const next: DraftRecord = {
      ...current, config, contentHash, revision: current.revision + 1, updatedAt, stale: true,
      validation: { valid: false, issues: current.editablePlan ? [{
        path: 'editablePlan', code: 'STALE_PLAN', message: 'Review the storyboard after changing the idea settings.'
      }] : [] }
    };
    if (!await replaceProjectDraft(connection, owner, id, patch.expectedRevision, next, session)) throw conflict();
    return draftView(next);
  }
  return transaction ? save(transaction) : inTransaction(connection.client, save);
}
