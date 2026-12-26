import 'server-only';
import { Long, MongoServerError, type ClientSession, type Db, type Filter } from 'mongodb';
import { z } from 'zod';
import { inTransaction, type DatabaseConnection } from './client.ts';
import { DatabaseError } from './config.ts';
import {
  accessSchema, commandSchema, conversationSchema, draftRecordSchema, opaqueId, preferenceSchema, projectSchema,
  validateRecord, type AccessRecord, type CommandRecord, type ConversationRecord, type DraftRecord,
  type PreferenceRecord, type ProjectRecord
} from './records.ts';

// These interfaces are server-side persistence primitives. A later domain
// service supplies the authenticated owner and checks command authorization.
export function projectRepository(db: Db, owner: string) {
  const ownerId = opaqueId.parse(owner);
  const projects = db.collection<ProjectRecord>('projects');
  const live = { ownerId, deletedAt: null };
  return {
    async find(projectId: string, session?: ClientSession) {
      const row = await projects.findOne({ ...live, _id: opaqueId.parse(projectId) }, { session });
      return row && validateRecord(projectSchema, row);
    },
    async list(limit = 20, before?: { updatedAt: Date; id: string }, flag?: keyof ProjectRecord['flags'], title?: RegExp) {
      const size = z.number().int().min(1).max(50).parse(limit);
      const filter: Filter<ProjectRecord> = { ...live };
      if (flag) filter[`flags.${flag}`] = true;
      if (title) filter.title = title;
      if (before) {
        const updatedAt = z.date().parse(before.updatedAt);
        filter.$or = [{ updatedAt: { $lt: updatedAt } }, { updatedAt, _id: { $lt: opaqueId.parse(before.id) } }];
      }
      const rows = await projects.find(filter).sort({ updatedAt: -1, _id: -1 }).limit(size + 1).toArray();
      return { items: rows.slice(0, size).map(row => validateRecord(projectSchema, row)), hasMore: rows.length > size };
    },
    async updateMetadata(project: ProjectRecord, changes: Partial<Pick<ProjectRecord, 'title' | 'selectedVideoId'>>,
      updatedAt: Date, session: ClientSession) {
      const row = await projects.findOneAndUpdate({ ...live, _id: project._id, revision: project.revision }, {
        $set: changes, $max: { updatedAt }, $inc: { revision: 1 }
      }, { session, returnDocument: 'after' });
      return row && validateRecord(projectSchema, row);
    },
    async tombstone(project: ProjectRecord, deletedAt: Date, session: ClientSession) {
      const result = await projects.updateOne({ ...live, _id: project._id, revision: project.revision }, {
        $set: { deletedAt }, $max: { updatedAt: deletedAt }, $inc: { revision: 1, contentRevision: Long.ONE }
      }, { session });
      return result.matchedCount === 1;
    }
  };
}

export function preferenceRepository(db: Db, owner: string) {
  const ownerId = opaqueId.parse(owner);
  const preferences = db.collection<PreferenceRecord>('preferences');
  return {
    async find(session?: ClientSession) {
      const row = await preferences.findOne({ ownerId }, { session });
      return row && validateRecord(preferenceSchema, row);
    },
    async insert(record: PreferenceRecord, session?: ClientSession) {
      if (record.ownerId !== ownerId) throw new DatabaseError('DB_OWNER_MISMATCH', 'Record owner differs.');
      await insertUnique(() => preferences.insertOne(validateRecord(preferenceSchema, record), { session }));
    },
    async compareAndSet(expectedRevision: number, next: Pick<PreferenceRecord, 'timezone' | 'defaultVoicePreset'>) {
      z.number().int().min(1).max(2147483646).parse(expectedRevision);
      preferenceSchema.pick({ timezone: true, defaultVoicePreset: true }).parse(next);
      const current = await preferences.findOne({ ownerId, revision: expectedRevision });
      if (!current) return false;
      const updated = validateRecord(preferenceSchema, { ...current, ...next, revision: current.revision + 1, updatedAt: new Date() });
      const result = await preferences.updateOne({ ownerId, revision: expectedRevision }, { $set: {
        timezone: updated.timezone, defaultVoicePreset: updated.defaultVoicePreset, revision: updated.revision, updatedAt: updated.updatedAt
      } });
      return result.matchedCount === 1;
    }
  };
}

export function accessRepository(db: Db) {
  return {
    async findByNormalizedEmail(email: string) {
      const row = await db.collection<AccessRecord>('internalAccess').findOne({ normalizedEmail: email.trim().toLowerCase() });
      return row && validateRecord(accessSchema, row);
    }
  };
}

export function commandRepository(db: Db, owner: string) {
  const ownerId = opaqueId.parse(owner);
  const commands = db.collection<CommandRecord>('commands');
  return {
    async find(scope: string, idempotencyKey: string, session: ClientSession) {
      commandSchema.pick({ scope: true, idempotencyKey: true }).parse({ scope, idempotencyKey });
      const row = await commands.findOne({ ownerId, scope, idempotencyKey }, { session });
      return row && validateRecord(commandSchema, row);
    },
    async insert(record: CommandRecord, session: ClientSession) {
      if (!session.inTransaction() || record.ownerId !== ownerId) throw new DatabaseError('DB_TRANSACTION_REQUIRED', 'Receipt requires an owner-scoped transaction.');
      await insertUnique(() => commands.insertOne(validateRecord(commandSchema, record), { session }));
    }
  };
}

async function insertUnique(work: () => Promise<unknown>) {
  try { await work(); }
  catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) throw new DatabaseError('DB_CONFLICT', 'A unique record already exists.');
    throw error;
  }
}

// T01: called within the later project-create command's transaction, alongside
// its accepted receipt. No HTTP command or account/session behavior here.
export async function insertProjectRecords(db: Db, owner: string, input: { project: ProjectRecord; draft: DraftRecord; conversation: ConversationRecord }, session: ClientSession) {
  if (!session.inTransaction()) throw new DatabaseError('DB_TRANSACTION_REQUIRED', 'Project creation requires a transaction.');
  const project = validateRecord(projectSchema, input.project);
  const draft = validateRecord(draftRecordSchema, input.draft);
  const conversation = validateRecord(conversationSchema, input.conversation);
  if ([project.ownerId, draft.ownerId, conversation.ownerId].some(id => id !== owner) ||
      draft.projectId !== project._id || conversation.projectId !== project._id ||
      conversation._id !== project.conversationId || draft.revision !== project.draftRevision ||
      project.deletedAt !== null)
    throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Project records have incompatible owner or parent references.');
  await insertUnique(() => db.collection<ProjectRecord>('projects').insertOne(project, { session }));
  await insertUnique(() => db.collection<DraftRecord>('drafts').insertOne(draft, { session }));
  await insertUnique(() => db.collection<ConversationRecord>('conversations').insertOne(conversation, { session }));
}

export async function readProjectDraft(connection: DatabaseConnection, owner: string, projectId: string, session?: ClientSession) {
  async function read(session: ClientSession) {
    const parent = await projectRepository(connection.db, owner).find(projectId, session);
    if (!parent) return null;
    const row = await connection.db.collection<DraftRecord>('drafts').findOne({ ownerId: owner, projectId }, { session });
    if (!row || row.revision !== parent.draftRevision) throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Draft checkpoint differs from project.');
    return validateRecord(draftRecordSchema, row);
  }
  return session ? read(session) : inTransaction(connection.client, read);
}

// Low-level CAS must write the live parent in the same transaction, so a
// concurrent tombstone or draft write cannot resurrect content.
export async function replaceProjectDraft(connection: DatabaseConnection, owner: string, projectId: string,
  expectedRevision: number, next: DraftRecord, session?: ClientSession) {
  const record = validateRecord(draftRecordSchema, next);
  if (record.ownerId !== owner || record.projectId !== projectId || record.revision !== expectedRevision + 1)
    throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Draft owner, parent or next revision differs.');
  async function replace(session: ClientSession) {
    if (!session.inTransaction()) throw new DatabaseError('DB_TRANSACTION_REQUIRED', 'Draft writes require a transaction.');
    const projects = connection.db.collection<ProjectRecord>('projects');
    const parent = await projects.updateOne({ _id: projectId, ownerId: owner, deletedAt: null, draftRevision: expectedRevision }, {
      $set: { draftRevision: record.revision, 'flags.drafts': true },
        ...(!record.editablePlan ? { $unset: { currentStoryboardId: '' } } : {}),
      $max: { updatedAt: record.updatedAt }, $inc: { contentRevision: Long.ONE }
    }, { session });
    if (!parent.matchedCount) return false;
    const result = await connection.db.collection<DraftRecord>('drafts').replaceOne({
      _id: record._id, ownerId: owner, projectId, revision: expectedRevision, createdAt: record.createdAt
    }, record, { session });
    if (!result.matchedCount) throw new DatabaseError('DB_REFERENCE_MISMATCH', 'Draft checkpoint differs from project.');
    return true;
  }
  return session ? replace(session) : inTransaction(connection.client, replace);
}
