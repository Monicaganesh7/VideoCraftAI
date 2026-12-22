import 'server-only';
import { randomUUID, randomBytes } from 'node:crypto';
import { Long, type ClientSession } from 'mongodb';
import { hash } from '../pipeline/hash.ts';
import { inTransaction, type DatabaseConnection } from '../db/client.ts';
import { DatabaseError } from '../db/config.ts';
import { normalizedEmail, accessSchema, validateRecord, type AccessRecord } from '../db/records.ts';
import { preferenceRepository } from '../db/repositories.ts';

export function normalizeEmail(email: string) {
  return normalizedEmail.parse(email.trim().toLowerCase());
}
export const newInvitation = () => randomBytes(32).toString('base64url');
const denied = () => new DatabaseError('REGISTRATION_NOT_ALLOWED', 'Registration is not available for these details.');
const collection = (connection: DatabaseConnection) => connection.db.collection<AccessRecord>('internalAccess');
const claimFields = (claim: AccessRecord) => ({
  _id: claim._id, normalizedEmail: claim.normalizedEmail, enabled: true, provisioningState: 'pending' as const,
  invitationHash: claim.invitationHash, invitationConsumedAt: { $exists: false },
  'registrationClaim.holder': claim.registrationClaim!.holder, 'registrationClaim.fence': claim.registrationClaim!.fence
});

// Operator has verified this address out of band. No invitation or password is
// persisted in plaintext; unclaimed invitations can be replaced explicitly.
export async function issueInvitation(connection: DatabaseConnection, rawEmail: string, secret: string, expiresAt: Date) {
  const email = normalizeEmail(rawEmail), now = new Date();
  if (!/^[A-Za-z0-9_-]{43}$/.test(secret) || expiresAt <= now || expiresAt.getTime() > now.getTime() + 7 * 86400_000)
    throw new DatabaseError('INVITATION_INVALID', 'Use a generated invitation expiring within seven days.');
  const access = collection(connection);
  const existing = await access.findOne({ normalizedEmail: email });
  const invitation = { enabled: true, provisioningState: 'pending' as const, invitationHash: hash(secret), invitationExpiresAt: expiresAt, updatedAt: now };
  if (existing) {
    if (existing.provisionedUserId || existing.registrationClaim || existing.invitationConsumedAt) throw denied();
    const result = await access.updateOne({ _id: existing._id, provisionedUserId: { $exists: false }, registrationClaim: { $exists: false }, invitationConsumedAt: { $exists: false } }, { $set: invitation });
    if (!result.matchedCount) throw denied();
  } else {
    await access.insertOne(validateRecord(accessSchema, {
      _id: randomUUID(), schemaVersion: 1, createdAt: now, normalizedEmail: email, ...invitation
    }));
  }
}

export async function claimInvitation(connection: DatabaseConnection, email: string, invitation: string) {
  const now = new Date(), holder = randomUUID();
  const claimed = await collection(connection).findOneAndUpdate({
    normalizedEmail: email, enabled: true, provisioningState: 'pending', provisionedUserId: { $exists: false },
    invitationHash: hash(invitation), invitationExpiresAt: { $gt: now }, invitationConsumedAt: { $exists: false },
    registrationClaim: { $exists: false }
  }, {
    $set: { registrationClaim: { holder, fence: Long.ONE, until: new Date(now.getTime() + 300_000) }, updatedAt: now }
  }, { returnDocument: 'after' });
  if (!claimed) throw denied();
  return validateRecord(accessSchema, claimed);
}

async function exactCredentialAccount(connection: DatabaseConnection, claim: AccessRecord, session: ClientSession) {
  const userId = claim.registrationClaim!.holder;
  const user = await connection.db.collection<{ _id: string }>('user').findOne({
    _id: userId, email: claim.normalizedEmail, emailVerified: true
  }, { session, projection: { _id: 1 } });
  const credential = await connection.db.collection('account').findOne({
    userId, accountId: userId, providerId: 'credential', password: { $type: 'string' }
  }, { session, projection: { _id: 1 } });
  return Boolean(user && credential);
}

export async function activateRegistration(connection: DatabaseConnection, claim: AccessRecord, operatorRecovery = false) {
  if (!claim.registrationClaim) throw denied();
  const userId = claim.registrationClaim.holder;
  const preferenceId = randomUUID();
  await inTransaction(connection.client, async session => {
    if (!await exactCredentialAccount(connection, claim, session)) throw denied();
    const now = new Date();
    const changed = await collection(connection).updateOne({
      ...claimFields(claim),
      ...(operatorRecovery ? { 'registrationClaim.until': { $lte: now } } : {
        'registrationClaim.until': { $gt: now }, invitationExpiresAt: { $gt: now }
      })
    }, {
      $set: { provisioningState: 'active', provisionedUserId: userId, invitationConsumedAt: now, updatedAt: now },
      $unset: { registrationClaim: '' }
    }, { session });
    if (!changed.matchedCount) throw denied();
    await preferenceRepository(connection.db, userId).insert({
      _id: preferenceId, ownerId: userId, schemaVersion: 1, createdAt: now, updatedAt: now,
      revision: 1, timezone: 'Asia/Kolkata', defaultVoicePreset: 'indian-english-female'
    }, session);
  });
}

// Only an operator may reconcile after the claim expires and the original
// registration process is known to have stopped. Never guess a matching user.
export async function reconcileRegistration(connection: DatabaseConnection, rawEmail: string, action: 'activate' | 'release') {
  const email = normalizeEmail(rawEmail);
  const claim = await collection(connection).findOne({ normalizedEmail: email, enabled: true, provisioningState: 'pending',
    'registrationClaim.until': { $lte: new Date() }, invitationConsumedAt: { $exists: false } });
  if (!claim?.registrationClaim) throw denied();
  if (action === 'activate') return activateRegistration(connection, claim, true);
  await inTransaction(connection.client, async session => {
    const userId = claim.registrationClaim!.holder;
    const user = await connection.db.collection<{ _id: string }>('user').findOne({
      $or: [{_id:userId}, {email}]
    }, { session, projection: { _id: 1 } });
    const account = await connection.db.collection('account').findOne({ userId }, { session, projection: { _id: 1 } });
    if (user || account) throw new DatabaseError('AUTH_RECONCILIATION_REQUIRED', 'An account exists; review the exact registration before releasing.');
    const result = await collection(connection).updateOne({ ...claimFields(claim), 'registrationClaim.until': { $lte: new Date() } },
      { $unset: { registrationClaim: '' }, $set: { updatedAt: new Date() } }, { session });
    if (!result.matchedCount) throw denied();
  });
}

export async function disableAccess(connection: DatabaseConnection, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  await inTransaction(connection.client, async session => {
    const record = await collection(connection).findOneAndUpdate({ normalizedEmail: email }, {
      $set: { enabled: false, provisioningState: 'disabled', updatedAt: new Date() }
    }, { session, returnDocument: 'after' });
    if (!record) throw new DatabaseError('ACCOUNT_NOT_FOUND', 'Account admission record is unavailable.');
    if (record.provisionedUserId) {
      const ownerId = record.provisionedUserId, at = new Date();
      await connection.db.collection('session').deleteMany({ userId: ownerId }, { session });
      const jobs = connection.db.collection<{ _id: string; projectId: string }>('jobs');
      const queued = await jobs.find({ ownerId, type: 'brainstorm', state: 'queued' }, { session }).toArray();
      for (const job of queued) {
        await jobs.updateOne({ _id: job._id, ownerId, state: 'queued' }, { $set: { state: 'cancelled', stage: 'finalize', finishedAt: at, updatedAt: at,
          error: { code: 'ACCESS_DISABLED', message: 'Account access is unavailable.', retryable: false, correlationId: job._id } }, $inc: { revision: 1 }, $unset: { activeSlot: '' } }, { session });
        await connection.db.collection('projects').updateOne({ ownerId, activeJobId: job._id }, { $unset: { activeJobId: '' }, $set: { 'flags.generating': false }, $inc: { contentRevision: Long.ONE } }, { session });
        await connection.db.collection('outbox').updateOne({ ownerId, projectId: job.projectId, aggregateId: job._id, state: 'pending' }, { $set: { state: 'sent', sentAt: at, updatedAt: at } }, { session });
      }
    }
  });
}
