import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createDatabaseConnection, type DatabaseConnection } from '../../src/db/client.ts';
import { initializeDatabase } from '../../src/db/migrations.ts';
import { readAuthConfig } from '../../src/auth/config.ts';
import { createAuth } from '../../src/auth/engine.ts';
import { setupAuth, assertAuthReady } from '../../src/auth/setup.ts';
import { handleSession, readSession, type AuthDependencies, type SessionAction } from '../../src/auth/http.ts';
import { claimInvitation, disableAccess, issueInvitation, newInvitation, reconcileRegistration } from '../../src/auth/admission.ts';
import { reserveAttempt } from '../../src/auth/throttle.ts';
import { hash } from '../../src/pipeline/hash.ts';

const origin = 'https://videocraft.example.test';
const config = readAuthConfig({ BETTER_AUTH_SECRET: 'test-secret-only-'.repeat(4), BETTER_AUTH_URL: origin });
const password = 'test-only-password-123';
let replica: MongoMemoryReplSet;
let pool: ReturnType<typeof createDatabaseConnection>;
let connection: DatabaseConnection;
let dependencies: AuthDependencies;
before(async () => {
  replica = await MongoMemoryReplSet.create({ binary: { version: '8.0.12', downloadDir: path.resolve('runs/mongodb-binaries') },
    replSet: { count: 1, ip: '127.0.0.1', storageEngine: 'wiredTiger' } });
  pool = createDatabaseConnection({ uri: replica.getUri(), database: 'videocraft_f03_test' });
  connection = await pool.get();
  await initializeDatabase(connection.db);
  await assert.rejects(assertAuthReady(connection, config), /authentication migration/);
  await setupAuth(connection, config);
  dependencies = { connection, config, auth: createAuth(connection, config) };
});
after(async () => { await pool?.close(); await replica?.stop(); });

function request(action: SessionAction, body?: unknown, cookie?: string, requestOrigin = origin) {
  const headers = new Headers({ origin: requestOrigin, 'Content-Type': 'application/json' });
  if (cookie) headers.set('cookie', cookie);
  return new Request(origin + '/api/session' + (action === 'session' ? '' : '/' + action), {
    method: action === 'session' ? 'GET' : 'POST', headers,
    ...(action === 'session' ? {} : { body: JSON.stringify(body ?? {}) })
  });
}
const call = (action: SessionAction, body?: unknown, cookie?: string, requestOrigin?: string) =>
  handleSession(request(action, body, cookie, requestOrigin), action, async () => dependencies);
const cookieOf = (response: Response) => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
async function invite(email: string, expiry = new Date(Date.now() + 3600000)) {
  const code = newInvitation();
  await issueInvitation(connection, email, code, expiry);
  return code;
}
const credentials = (email: string, invitation: string) => ({ email, name: 'Test Creator', password, invitation });

test('auth configuration redacts secrets and requires HTTPS in production; operator migration is repeatable', async () => {
  assert.throws(() => readAuthConfig({ BETTER_AUTH_SECRET: 'secret-value', BETTER_AUTH_URL: origin }), /random BETTER_AUTH_SECRET/);
  assert.throws(() => readAuthConfig({ BETTER_AUTH_SECRET: config.secret, BETTER_AUTH_URL: 'http://localhost:3000', NODE_ENV: 'production' }), /HTTPS/);
  assert.equal((await setupAuth(connection, config)).state, 'verified');
  await assertAuthReady(connection, config);
  const db = connection.db;
  for (const [name, key, unique] of [['user','email',true],['session','token',true],['session','userId',false],['account','userId',false],['verification','identifier',false]] as const) {
    assert.ok((await db.collection(name).indexes()).some(index => index.key[key] === 1 && Boolean(index.unique) === unique), name + '/' + key);
  }
  assert.equal(await db.collection('schemaMigrations').countDocuments({state:'completed'}),2);
  const direct = await dependencies.auth.api.signUpEmail({ body:{email:'native@example.test',name:'Bypass',password},asResponse:true });
  assert.equal(direct.ok,false);
  assert.equal(await db.collection('user').countDocuments({ email:'native@example.test' }),0);
});

test('invitation registration, secure cookie, strict DTO, session read, logout and login', async () => {
  const email = 'creator@example.test', invitation = await invite(email);
  const saved = await connection.db.collection('internalAccess').findOne({ normalizedEmail:email });
  assert.equal(saved?.invitationHash,hash(invitation));
  assert.ok(!JSON.stringify(saved).includes(invitation));
  const registration = await call('sign-up',credentials(email.toUpperCase(), invitation));
  const payload = await registration.json();
  assert.equal(registration.status,201,JSON.stringify(payload));
  assert.deepEqual(Object.keys(payload.data).sort(),['capabilities','expiresAt','user','workspaceId']);
  assert.deepEqual(Object.keys(payload.data.user).sort(),['email','id','name']);
  assert.equal(payload.data.workspaceId,payload.data.user.id);
  assert.equal(payload.data.user.email,email);
  const remainingSeconds = (new Date(payload.data.expiresAt).getTime()-Date.now())/1000;
  assert.ok(remainingSeconds > 7*86400-30 && remainingSeconds <= 7*86400);
  assert.ok(!JSON.stringify(payload).includes(invitation));
  assert.ok(!JSON.stringify(payload).includes(password));
  assert.equal(registration.headers.get('cache-control'),'private, no-store');
  const tokenCookie = registration.headers.getSetCookie().find(value => value.includes('session_token='))!;
  assert.match(tokenCookie,/HttpOnly/i); assert.match(tokenCookie,/Secure/i); assert.match(tokenCookie,/SameSite=Lax/i);
  const cookie = cookieOf(registration);
  const active = await connection.db.collection('internalAccess').findOne({ normalizedEmail:email });
  assert.equal(active?.provisioningState,'active'); assert.ok(active?.invitationConsumedAt); assert.equal(active?.registrationClaim,undefined);
  assert.equal(active?.provisionedUserId,payload.data.user.id);
  assert.equal(await connection.db.collection('preferences').countDocuments({ownerId:active?.provisionedUserId}),1);
  const credential = await connection.db.collection('account').findOne({userId:active?.provisionedUserId,providerId:'credential'});
  assert.ok(credential?.password && credential.password !== password);
  const session = await call('session',undefined,cookie);
  assert.equal(session.status,200);
  assert.equal((await session.json()).data.workspaceId,payload.data.workspaceId);
  assert.equal((await call('sign-up',credentials(email,invitation))).status,403);
  assert.equal((await call('sign-in',{email,password:'incorrect-password'})).status,401);
  const signedOut = await call('sign-out',{},cookie);
  assert.equal(signedOut.status,204); assert.match(signedOut.headers.getSetCookie().join('\n'),/Max-Age=0/i);
  assert.equal((await call('session',undefined,cookie)).status,401);
  assert.equal((await call('sign-out',{},cookie)).status,204);
  const signedIn = await call('sign-in',{email,password});
  assert.equal(signedIn.status,200);
  const freshCookie = cookieOf(signedIn);
  await disableAccess(connection,email);
  assert.notEqual((await call('session',undefined,freshCookie)).status,200);
  assert.equal((await call('sign-in',{email,password})).status,401);
});

test('invalid or expired invitations and cross-origin or unknown fields cannot create accounts', async () => {
  const email = 'denied@example.test';
  const valid = await invite(email);
  assert.equal((await call('sign-up',credentials(email,valid),undefined,'https://attacker.example.test')).status,403);
  assert.equal((await call('sign-up',{...credentials(email,valid),ownerId:'forged'})).status,422);
  assert.equal((await call('sign-up',credentials(email,'bad-code'))).status,403);
  assert.equal((await call('sign-up',credentials('other@example.test',valid))).status,403);
  await connection.db.collection('internalAccess').updateOne({normalizedEmail:email},{$set:{invitationExpiresAt:new Date(0)}});
  assert.equal((await call('sign-up',credentials(email,valid))).status,403);
  assert.equal(await connection.db.collection('user').countDocuments({email}),0);
  const oversize = await call('sign-up',{...credentials(email,valid),name:'x'.repeat(257*1024)});
  assert.equal(oversize.status,413);
  assert.equal((await call('session')).status,401);
});

test('concurrent invitation redemption admits exactly one user; server session rechecks access', async () => {
  const email = 'concurrent@example.test', code = await invite(email);
  const responses = await Promise.all([call('sign-up',credentials(email,code)),call('sign-up',credentials(email,code))]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,403]);
  assert.equal(await connection.db.collection('user').countDocuments({email}),1);
  const cookie = cookieOf(responses.find(r=>r.status===201)!);
  const session = await readSession(dependencies,new Headers({cookie}));
  await connection.db.collection('internalAccess').updateOne({provisionedUserId:session.user.id},{$set:{enabled:false,provisioningState:'disabled'}});
  assert.equal((await call('session',undefined,cookie)).status,403);
});

test('expired claims need explicit reconciliation and exact credential account, never guessed ownership', async () => {
  const email = 'recover@example.test', code = await invite(email);
  const claim = await claimInvitation(connection,email,code);
  const auth = createAuth(connection,config,{userId:claim.registrationClaim!.holder,email});
  const created = await auth.api.signUpEmail({body:{email,password,name:'Recovery test'},asResponse:true});
  assert.equal(created.ok,true);
  assert.equal(created.headers.getSetCookie().length,0);
  assert.equal((await call('sign-in',{email,password})).status,401);
  await assert.rejects(reconcileRegistration(connection,email,'activate'),/Registration is not available/);
  await connection.db.collection('internalAccess').updateOne({normalizedEmail:email},{$set:{'registrationClaim.until':new Date(0)}});
  await assert.rejects(claimInvitation(connection,email,code),/Registration is not available/);
  await assert.rejects(reconcileRegistration(connection,email,'release'),/account exists/);
  await reconcileRegistration(connection,email,'activate');
  const restored = await call('sign-in',{email,password});
  assert.equal(restored.status,200);
  await connection.db.collection('session').updateMany({userId:claim.registrationClaim!.holder},{$set:{expiresAt:new Date(0)}});
  assert.equal((await call('session',undefined,cookieOf(restored))).status,401);
  assert.equal((await call('sign-out',{},cookieOf(restored))).status,204);
  const releaseEmail = 'release@example.test', releaseCode = await invite(releaseEmail);
  await claimInvitation(connection,releaseEmail,releaseCode);
  await connection.db.collection('internalAccess').updateOne({normalizedEmail:releaseEmail},{$set:{'registrationClaim.until':new Date(0)}});
  await reconcileRegistration(connection,releaseEmail,'release');
  assert.equal((await call('sign-up',credentials(releaseEmail,releaseCode))).status,201);
});

test('an unrelated existing credential account cannot be activated by an invitation', async () => {
  const email = 'unrelated@example.test', unrelatedId = randomUUID();
  const unrelated = createAuth(connection,config,{userId:unrelatedId,email});
  assert.equal((await unrelated.api.signUpEmail({body:{email,password,name:'Unrelated'},asResponse:true})).ok,true);
  const code = await invite(email);
  assert.equal((await call('sign-up',credentials(email,code))).status,403);
  const access = await connection.db.collection('internalAccess').findOne({normalizedEmail:email});
  assert.equal(access?.provisionedUserId,undefined);
  assert.equal(access?.invitationConsumedAt,undefined);
  assert.notEqual(access?.registrationClaim.holder,unrelatedId);
  assert.equal((await call('sign-in',{email,password})).status,401);
});

test('failed login and registration attempts are limited by normalized email and conservative IP bucket', async () => {
  for (let i=0;i<5;i++) assert.equal((await call('sign-in',{email:'rate@example.test',password})).status,401);
  const limited = await call('sign-in',{email:'RATE@example.test',password});
  assert.equal(limited.status,429); assert.ok(Number(limited.headers.get('retry-after'))>0);
  for(let i=0;i<5;i++) assert.equal((await call('sign-up',credentials('rate-signup@example.test','wrong'))).status,403);
  assert.equal((await call('sign-up',credentials('rate-signup@example.test','wrong'))).status,429);
  const db = connection.db;
  assert.equal(await db.collection('rateLimitBuckets').countDocuments({subjectHash: 'rate@example.test'}),0);
  const uniqueConfig = { ...config, secret: randomUUID().repeat(2) };
  for (let i=0;i<30;i++) await reserveAttempt(connection,uniqueConfig,'sign-in','ip'+i+'@example.test',new Headers({'x-forwarded-for':'192.0.2.'+i}));
  await assert.rejects(reserveAttempt(connection,uniqueConfig,'sign-in','ip31@example.test',new Headers({'x-forwarded-for':'203.0.113.1'})),/Too many attempts/);
});
