// Music Teacher API: email sign-up with a 6-digit code, password log-in, cookie sessions.
// Static files are served by Caddy (see Caddyfile); this process only answers /api/*.
import http from 'node:http';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const scrypt = promisify(crypto.scrypt);
const CODE_TTL = 10 * 60e3, RESEND_GAP = 60e3, MAX_TRIES = 5, SESSION_TTL = 30 * 864e5;
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, agreed_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);`);
  return db;
}

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  const got = await scrypt(pw, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

// sendMail({ to, code }) is injected so tests (and dev without SMTP) never send real mail
export function createApp({ db, sendMail, secureCookie = true, now = Date.now }) {
  const ipHits = new Map(); // shortcut: in-memory per-IP limit, resets on restart; move to the db if running several processes
  const limited = ip => {
    const t = now(), hits = (ipHits.get(ip) || []).filter(x => t - x < 3600e3);
    hits.push(t); ipHits.set(ip, hits);
    return hits.length > 10;
  };
  const cookie = (token, maxAge) => `mt_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie ? '; Secure' : ''}`;
  const startSession = userId => {
    const token = crypto.randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)').run(sha(token), userId, now() + SESSION_TTL);
    return cookie(token, SESSION_TTL / 1000);
  };
  const sessionUser = req => {
    const token = /(?:^|;\s*)mt_session=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
    if (!token) return null;
    return db.prepare('SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id WHERE token = ? AND expires > ?').get(sha(token), now()) || null;
  };

  const routes = {
    async 'POST /api/signup/code'({ email, agree }, req) {
      email = String(email || '').trim().toLowerCase();
      if (!EMAIL.test(email) || email.length > 254) return [400, { error: 'bad_email' }];
      if (agree !== true) return [400, { error: 'agree' }];
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return [409, { error: 'exists' }];
      const prev = db.prepare('SELECT sent_at FROM codes WHERE email = ?').get(email);
      if ((prev && now() - prev.sent_at < RESEND_GAP) || limited(req.socket.remoteAddress)) return [429, { error: 'wait' }];
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      db.prepare('INSERT OR REPLACE INTO codes (email, hash, expires, tries, sent_at) VALUES (?, ?, ?, 0, ?)').run(email, sha(email + ':' + code), now() + CODE_TTL, now());
      try { await sendMail({ to: email, code }); }
      catch (e) { console.error('mail failed', e.message); db.prepare('DELETE FROM codes WHERE email = ?').run(email); return [502, { error: 'mail_fail' }]; }
      return [200, { ok: true }];
    },
    async 'POST /api/signup/verify'({ email, code, password }) {
      email = String(email || '').trim().toLowerCase();
      const row = db.prepare('SELECT * FROM codes WHERE email = ?').get(email);
      if (!row || row.expires < now() || row.tries >= MAX_TRIES) return [400, { error: 'expired' }];
      const ok = crypto.timingSafeEqual(Buffer.from(sha(email + ':' + String(code || '').trim())), Buffer.from(row.hash));
      if (!ok) { db.prepare('UPDATE codes SET tries = tries + 1 WHERE email = ?').run(email); return [400, { error: 'bad_code' }]; }
      if (typeof password !== 'string' || password.length < 8 || password.length > 200) return [400, { error: 'weak_password' }];
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return [409, { error: 'exists' }];
      const { lastInsertRowid } = db.prepare('INSERT INTO users (email, pass, agreed_at, created_at) VALUES (?, ?, ?, ?)').run(email, await hashPassword(password), row.sent_at, now());
      db.prepare('DELETE FROM codes WHERE email = ?').run(email);
      return [200, { email }, startSession(Number(lastInsertRowid))];
    },
    async 'POST /api/login'({ email, password }, req) {
      email = String(email || '').trim().toLowerCase();
      if (limited(req.socket.remoteAddress)) return [429, { error: 'wait' }];
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (!user || typeof password !== 'string' || !(await checkPassword(password, user.pass))) return [401, { error: 'bad_login' }];
      return [200, { email }, startSession(user.id)];
    },
    async 'POST /api/logout'(_, req) {
      const token = /(?:^|;\s*)mt_session=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
      if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(sha(token));
      return [200, { ok: true }, cookie('', 0)];
    },
    async 'GET /api/me'(_, req) {
      const user = sessionUser(req);
      return user ? [200, { email: user.email }] : [401, { error: 'no_session' }];
    },
  };

  return http.createServer(async (req, res) => {
    const send = (status, body, setCookie) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(setCookie && { 'set-cookie': setCookie }) });
      res.end(JSON.stringify(body));
    };
    const route = routes[`${req.method} ${req.url.split('?')[0]}`];
    if (!route) return send(404, { error: 'not_found' });
    // POSTs must be JSON from our own page: blocks cross-site form posts riding on the session cookie
    if (req.method === 'POST' && !String(req.headers['content-type']).startsWith('application/json')) return send(415, { error: 'json_only' });
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 10_000) return send(413, { error: 'too_big' }); }
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { return send(400, { error: 'bad_json' }); }
    try { send(...await route(body, req)); }
    catch (e) { console.error(e); send(500, { error: 'server' }); }
  });
}

// Run directly: node server.js (env: see README "서버")
if (import.meta.url === `file://${process.argv[1]}`) {
  const { SMTP_HOST, SMTP_PORT = '465', SMTP_USER, SMTP_PASS, MAIL_FROM = SMTP_USER, PORT = '8787', DB_FILE = 'music-teacher.db', NODE_ENV } = process.env;
  let sendMail;
  if (SMTP_HOST) {
    const { default: nodemailer } = await import('nodemailer');
    const mailer = nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT), secure: SMTP_PORT === '465', auth: { user: SMTP_USER, pass: SMTP_PASS } });
    sendMail = ({ to, code }) => mailer.sendMail({
      from: MAIL_FROM, to, subject: `[뮤직티처] 인증번호 ${code}`,
      text: `뮤직티처 회원가입 인증번호: ${code}\n10분 안에 입력해 주세요. 직접 요청하지 않았다면 이 메일을 무시하세요.`,
    });
  } else if (NODE_ENV === 'production') {
    throw new Error('SMTP_HOST is required in production');
  } else {
    sendMail = async ({ to, code }) => console.log(`[dev] code for ${to}: ${code}`); // no SMTP: show the code in the log
  }
  createApp({ db: openDb(DB_FILE), sendMail, secureCookie: NODE_ENV === 'production' })
    .listen(Number(PORT), '127.0.0.1', () => console.log(`API on 127.0.0.1:${PORT}`));
}
