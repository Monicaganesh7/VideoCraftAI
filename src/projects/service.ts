import 'server-only';
import { randomUUID } from 'node:crypto';
import { Long, type ClientSession } from 'mongodb';
import type { z } from 'zod';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { DatabaseError } from '../db/config.ts';
import { commandRepository, insertProjectRecords, preferenceRepository, projectRepository } from '../db/repositories.ts';
import type { CommandRecord, DraftConfig, ProjectRecord } from '../db/records.ts';
import { HttpFailure } from '../http/request.ts';
import { key } from '../pipeline/hash.ts';
import { emptyProjectFlags, finishLocalCleanup, insertCleanup, prepareCleanup } from './cleanup.ts';
import {
  deletionAccepted, jobPath, projectCreateScope, projectPath, projectView,
  type createProject, type deleteProject, type listProjects, type patchProject
} from './contracts.ts';
import { decodeProjectCursor, encodeProjectCursor } from './cursor.ts';
import { projectViewSchema } from './model.ts';
import { assertProjectCleanupReady } from './setup.ts';

export const projectNotFound = () => new HttpFailure(404, 'NOT_FOUND', 'Resource not found.');
const newId = (prefix: string) => prefix + '_' + randomUUID();
const base = (_id: string, at: Date) => ({ _id, schemaVersion: 1 as const, createdAt: at, updatedAt: at });

function checkRevision(project: ProjectRecord, expectedRevision: number) {
  if (project.revision === expectedRevision && project.revision < 2147483647) return;
  throw new HttpFailure(409, 'REVISION_CONFLICT', 'This project changed. Reload it before retrying.', {
    currentRevision: project.revision, reloadUrl: projectPath(project._id)
  });
}

type Accepted = { projectId: string; resourceIds: string[]; data: Record<string, unknown> };

export function projectService(connection: DatabaseConnection, ownerId: string, secret: string) {
  const { db, client } = connection;
  const projects = projectRepository(db, ownerId);
  const commands = commandRepository(db, ownerId);

  async function live(projectId: string, session?: ClientSession) {
    const project = await projects.find(projectId, session);
    if (!project) throw projectNotFound();
    return project;
  }

  async function command(scope: string, idempotencyKey: string, validatedBody: object, status: 201 | 202,
    execute: (session: ClientSession) => Promise<Accepted>) {
    const receiptBase = base(newId('cmd'), new Date());
    const requestHash = key(validatedBody);

    async function replay(receipt: CommandRecord, session: ClientSession) {
      if (!receipt.projectId || receipt.responseStatus !== status)
        throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Command receipt target differs.');
      // A creation response can expose project details. Reauthorize its original
      // target before comparing body hashes or looking at the stored result.
      if (status === 201) await live(receipt.projectId, session);
      else if (scope !== 'DELETE ' + projectPath(receipt.projectId))
        throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Deletion receipt target differs.');
      if (receipt.requestHash !== requestHash)
        throw new HttpFailure(409, 'IDEMPOTENCY_KEY_REUSED', 'Use a different key for a different request.');
      return { projectId: receipt.projectId, data: receipt.responseBody, replayed: true };
    }

    try {
      return await inTransaction(client, async session => {
        const previous = await commands.find(scope, idempotencyKey, session);
        if (previous) return replay(previous, session);
        const result = await execute(session);
        try {
          await commands.insert({
            ...receiptBase, ownerId, projectId: result.projectId, scope, idempotencyKey, requestHash,
            state: 'accepted', responseStatus: status, responseBody: result.data, resourceIds: result.resourceIds
          }, session);
        } catch (error) {
          if (error instanceof DatabaseError && error.code === 'DB_CONFLICT')
            throw new HttpFailure(409, 'COMMAND_IN_PROGRESS', 'Retry with the same request and key.');
          throw error;
        }
        return { projectId: result.projectId, data: result.data, replayed: false };
      });
    } catch (error) {
      if (!(error instanceof HttpFailure) || error.code !== 'COMMAND_IN_PROGRESS') throw error;
      // The losing transaction has rolled back. Read the winning receipt from
      // a fresh snapshot and recheck authorization before replay.
      return inTransaction(client, async session => {
        const winner = await commands.find(scope, idempotencyKey, session);
        if (!winner) throw error;
        return replay(winner, session);
      });
    }
  }

  return {
    async list({ filter, limit, cursor, q }: z.infer<typeof listProjects>) {
      const before = cursor === undefined ? undefined : decodeProjectCursor(cursor, ownerId, filter, secret, q);
      const flag = filter === 'all' ? undefined : filter === 'needs_attention' ? 'needsAttention' : filter;
      const title = q ? new RegExp(q.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&'), 'i') : undefined;
      const { items, hasMore } = await projects.list(limit, before, flag, title);
      const last = items.at(-1);
      const nextCursor = hasMore && last
        ? encodeProjectCursor({ updatedAt: last.updatedAt, id: last._id }, ownerId, filter, secret, q)
        : null;
      return { data: items.map(projectView), page: { hasMore, nextCursor } };
    },
    async get(projectId: string) {
      return projectView(await live(projectId));
    },
    async create(body: z.infer<typeof createProject>, idempotencyKey: string) {
      const at = new Date();
      const projectId = newId('prj');
      const conversationId = newId('cnv');
      const draftId = newId('dft');
      const project: ProjectRecord = {
        ...base(projectId, at), ownerId, title: body.title, revision: 1, draftRevision: 1, contentRevision: Long.ONE,
        conversationId, deletedAt: null, flags: { ...emptyProjectFlags, drafts: true }
      };
      const result = await command(projectCreateScope, idempotencyKey, body, 201, async session => {
        const preferences = await preferenceRepository(db, ownerId).find(session);
        const config: DraftConfig = {
          topic: '', notes: '', script: '', audience: '', category: 'educational', targetSeconds: 30,
          voicePreset: preferences?.defaultVoicePreset ?? 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal'
        };
        await insertProjectRecords(db, ownerId, {
          project,
          draft: {
            ...base(draftId, at), ownerId, projectId, revision: 1, config, editablePlan: null, stale: true,
            contentHash: key({ config, editablePlan: null }), canonicalizationVersion: 1, validation: { valid: false, issues: [] }
          },
          conversation: { ...base(conversationId, at), ownerId, projectId, kind: 'project', nextSequence: Long.ONE }
        }, session);
        return { projectId, resourceIds: [projectId, draftId, conversationId], data: projectView(project) };
      });
      const data = projectViewSchema.parse(result.data);
      if (data.id !== result.projectId) throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Creation receipt target differs.');
      return { data, replayed: result.replayed, location: projectPath(data.id) };
    },
    async patch(projectId: string, { expectedRevision, title, selectedVideoId }: z.infer<typeof patchProject>) {
      const at = new Date();
      return inTransaction(client, async session => {
        const current = await live(projectId, session);
        checkRevision(current, expectedRevision);
        if (selectedVideoId !== undefined) {
          const selected = await db.collection<{ _id: string; ownerId: string; projectId: string; state: string }>('videos')
            .findOne({ _id: selectedVideoId, ownerId, projectId }, { session, projection: { state: 1 } });
          if (!selected) throw projectNotFound();
          if (selected.state !== 'ready_for_review' && selected.state !== 'approved')
            throw new HttpFailure(422, 'VIDEO_NOT_READY', 'Select a ready or approved video.');
        }
        const updated = await projects.updateMetadata(current, {
          ...(title !== undefined ? { title } : {}), ...(selectedVideoId !== undefined ? { selectedVideoId } : {})
        }, at, session);
        if (!updated) throw projectNotFound();
        return projectView(updated);
      });
    },
    async remove(projectId: string, body: z.infer<typeof deleteProject>, idempotencyKey: string) {
      const at = new Date();
      const cleanup = prepareCleanup(ownerId, projectId, at);
      const result = await command('DELETE ' + projectPath(projectId), idempotencyKey, body, 202, async session => {
        const current = await live(projectId, session);
        checkRevision(current, body.expectedRevision);
        await assertProjectCleanupReady(db, session);
        if (!await projects.tombstone(current, at, session)) throw projectNotFound();
        await insertCleanup(db, cleanup, session);
        const jobId = cleanup.job._id;
        return {
          projectId, resourceIds: [jobId], data: {
            jobId, resource: { kind: 'project', id: projectId }, state: 'queued', statusUrl: jobPath(jobId)
          }
        };
      });
      const data = deletionAccepted.parse(result.data);
      if (data.resource.id !== projectId || data.statusUrl !== jobPath(data.jobId))
        throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Deletion receipt target differs.');
      // Dispatch locally after commit. If interrupted, the same DELETE and key
      // re-dispatch the persisted job without repeating command admission.
      await finishLocalCleanup(connection, ownerId, projectId, data.jobId).catch(() => undefined);
      return { data, replayed: result.replayed, location: data.statusUrl };
    }
  };
}
