// Sign-up flow against an in-memory db and a fake mailer: npm test
import assert from 'node:assert/strict';
import { createApp, openDb } from './server.js';

let clock = 1_000_000;
const mails = [];
const app = createApp({ db: openDb(':memory:'), sendMail: async m => mails.push(m), secureCookie: false, now: () => clock });
await new Promise(r => app.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${app.address().port}`;
const call = async (path, body, cookie) => {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, json: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('ok -', name); };

try {
  const email = 'Someone@Example.com', pw = 'correct horse';
  await ok('code request validates email and consent', async () => {
    assert.equal((await call('/api/signup/code', { email: 'nope', agree: true })).json.error, 'bad_email');
    assert.equal((await call('/api/signup/code', { email, agree: false })).json.error, 'agree');
  });
  await ok('code is mailed once; resend within a minute is refused', async () => {
    assert.equal((await call('/api/signup/code', { email, agree: true })).status, 200);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'someone@example.com');
    assert.match(mails[0].code, /^\d{6}$/);
    assert.equal((await call('/api/signup/code', { email, agree: true })).json.error, 'wait');
  });
  await ok('wrong code, weak password and expiry are refused', async () => {
    const wrong = mails[0].code === '000000' ? '111111' : '000000';
    assert.equal((await call('/api/signup/verify', { email, code: wrong, password: pw })).json.error, 'bad_code');
    assert.equal((await call('/api/signup/verify', { email, code: mails[0].code, password: 'short' })).json.error, 'weak_password');
    clock += 11 * 60e3;
    assert.equal((await call('/api/signup/verify', { email, code: mails[0].code, password: pw })).json.error, 'expired');
  });
  let session;
  await ok('fresh code signs up and starts a session', async () => {
    assert.equal((await call('/api/signup/code', { email, agree: true })).status, 200);
    const r = await call('/api/signup/verify', { email, code: mails[1].code, password: pw });
    assert.equal(r.status, 200); assert.equal(r.json.email, 'someone@example.com');
    session = r.cookie;
    assert.equal((await call('/api/me', null, session)).json.email, 'someone@example.com');
    assert.equal((await call('/api/signup/code', { email, agree: true })).json.error, 'exists');
  });
  await ok('five wrong codes burn the code', async () => {
    const e2 = 'two@example.com';
    await call('/api/signup/code', { email: e2, agree: true });
    const code = mails.at(-1).code, wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await call('/api/signup/verify', { email: e2, code: wrong, password: pw });
    assert.equal((await call('/api/signup/verify', { email: e2, code, password: pw })).json.error, 'expired');
  });
  await ok('log out, log in, wrong password', async () => {
    await call('/api/logout', {}, session);
    assert.equal((await call('/api/me', null, session)).status, 401);
    assert.equal((await call('/api/login', { email, password: 'wrong pass' })).json.error, 'bad_login');
    const r = await call('/api/login', { email, password: pw });
    assert.equal((await call('/api/me', null, r.cookie)).json.email, 'someone@example.com');
  });
  await ok('non-JSON posts are refused (no cross-site form posts)', async () => {
    const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a' });
    assert.equal(res.status, 415);
  });
  console.log(`${n} checks passed`);
} finally {
  app.close();
}
