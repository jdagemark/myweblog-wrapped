// The web server: login, the year's figures as JSON, and the page.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { client } from './myweblog.mjs';
import { calculate } from './stats.mjs';
import { airports, makeLookup, fieldsIn } from './airfields.mjs';
import { loadClub, todayIn, defaultYear } from './club.mjs';
import { renderPage, renderIcon } from './page.mjs';
import { sessions, cookieHeader, readCookie } from './session.mjs';
import { demoYear, DEMO_LOGINS } from './demo.mjs';
import { recorder } from './usage.mjs';
import { loginLimits } from './login-limits.mjs';

const PORT = Number(process.env.PORT ?? 3000);
const DEMO = process.env.DEMO === '1';
// Costs are hidden unless turned on. When off, no transactions are fetched.
const SHOW_COSTS = process.env.SHOW_COSTS === '1';
const club = readClub();
const YEAR = Number(process.env.YEAR || defaultYear(todayIn(club.timeZone)));
const DATA_DIR = process.env.DATA_DIR ?? '/data';
const TOKEN_FILE = process.env.TOKEN_FILE ?? '/run/secrets/myweblog-token';
const SECURE = process.env.SECURE_COOKIE !== '0' && !DEMO;
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function readClub() {
  try { return loadClub(); } catch (e) { console.error(e.message); process.exit(1); }
}

const log = (...a) => console.log(new Date().toISOString(), ...a);
fs.mkdirSync(DATA_DIR, { recursive: true });

function secret() {
  const file = path.join(DATA_DIR, 'session-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}
const S = sessions(secret());
const usage = recorder(path.join(DATA_DIR, 'usage.jsonl'), undefined, club.timeZone);
const record = (kind, user) => { if (!club.recordUsage) return; try { usage[kind](user); } catch (e) { log('usage not recorded:', e.message); } };

function readToken() {
  try {
    const lines = fs.readFileSync(TOKEN_FILE, 'utf8').split('\n').map(s => s.trim());
    if (lines[0] && lines[1]) return lines;
    console.error('The myWebLog token file must have the token on line 1 and the client id on line 2.');
  } catch (e) { console.error(`The myWebLog token cannot be read: ${e.message}`); }
  process.exit(1);
}

let api = null;
if (!DEMO) {
  const [token, clientId] = readToken();
  api = client({ token, clientId });
}

// Today where the club is, but never past the end of the year being summed up.
function asOfDate() {
  const today = todayIn(club.timeZone);
  return today < `${YEAR}-12-31` ? today : `${YEAR}-12-31`;
}

let year = null;

async function refresh() {
  const asOf = asOfDate();
  let flights, previous, transactions;
  if (DEMO) {
    ({ flights, transactions } = demoYear(YEAR, club));
    if (!SHOW_COSTS) transactions = [];
    previous = demoYear(YEAR - 1, club).flights;
  } else {
    [flights, previous, transactions] = await Promise.all([
      api.flights(`${YEAR}-01-01`, asOf), api.flights(`${YEAR - 1}-01-01`, `${YEAR - 1}-12-31`),
      SHOW_COSTS ? api.transactions(`${YEAR}-01-01`, asOf) : [],
    ]);
  }
  const lookup = makeLookup(await airports(fieldsIn([...flights, ...previous], club), DATA_DIR, log), club);
  if (!lookup(club.home.code)) log(`the home field ${club.home.code} has no position: give home.lat, home.lon and home.country in the club settings`);
  year = calculate({ flights, previous, transactions, asOf, lookup, club });
  log(`figures ready: ${flights.length} flights up to ${asOf}`);
}

const pruneUsage = () => { try { usage.prune(); } catch (e) { log('usage not pruned:', e.message); } };
pruneUsage();

// Once a day, a little after four in the morning server time.
function scheduleRefresh() {
  const next = new Date();
  next.setHours(4, 10, 0, 0);
  if (next <= new Date()) next.setDate(next.getDate() + 1);
  setTimeout(async () => {
    pruneUsage();
    try { await refresh(); } catch (e) { log('refresh failed:', e.message); }
    scheduleRefresh();
  }, next - new Date());
}

const limits = loginLimits();
const TOO_MANY = { error: 'För många försök just nu. Vänta tio minuter och försök igen.' };

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 10000) throw new Error('too large');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

function send(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}

async function login(req, res) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() ?? req.socket.remoteAddress;
  let input;
  try { input = await body(req); } catch { return send(res, 400, { error: 'Felaktig begäran.' }); }
  const username = String(input.username ?? '').trim();
  const password = String(input.password ?? '');
  if (!username || !password) return send(res, 400, { error: 'Fyll i användarnamn och lösenord.' });
  const check = limits.start(ip, username);
  if (!check) return send(res, 429, TOO_MANY);
  let result;
  if (DEMO) {
    const id = DEMO_LOGINS[username.toLowerCase()];
    const m = id && demoYear(YEAR, club).members.find(x => x.id === id);
    result = m ? { valid: true, user: m } : { valid: false };
  } else {
    try { result = await api.checkLogin(username, password); }
    catch (e) { check.forget(); log('login check failed:', e.message); return send(res, 502, { error: 'Kunde inte nå myWebLog just nu. Försök igen om en stund.' }); }
  }
  if (result.busy) {
    check.pause(result.waitMs, result.userOnly);
    log(`myWebLog asks us to wait ${Math.round(result.waitMs / 1000)} s with login checks (${result.userOnly ? 'one username' : 'the whole token'})`);
    return send(res, 429, TOO_MANY);
  }
  if (!result.valid) return send(res, 401, { error: 'Fel användarnamn eller lösenord, eller inte aktiv medlem i klubben.' });
  check.forget();
  record('login', result.user);
  send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(S.create(result.user), SECURE) });
}

// The two files with the club's name and colours in them.
const FILLED = {
  'index.html': renderPage(fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'), club, YEAR),
  'icon.svg': renderIcon(fs.readFileSync(path.join(PUBLIC, 'icon.svg'), 'utf8'), club),
};

function staticFile(req, res) {
  const url = new URL(req.url, 'http://x');
  const name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.join(PUBLIC, path.normalize(name));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Hittades inte');
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  const filled = FILLED[path.relative(PUBLIC, file)];
  if (filled) return res.end(filled);
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const user = S.read(readCookie(req.headers.cookie));
    if (url.pathname === '/api/login' && req.method === 'POST') return await login(req, res);
    if (url.pathname === '/api/logout' && req.method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', SECURE, 0) });
    if (url.pathname === '/api/wrapped' && req.method === 'GET') {
      if (!user) return send(res, 401, { error: 'Inte inloggad.' });
      if (!year) return send(res, 503, { error: 'Siffrorna räknas fram. Försök igen om en minut.' });
      record('visit', user);
      return send(res, 200, { club: year.club, me: year.personal(user.id, user.name) });
    }
    if (url.pathname === '/healthz') return send(res, year ? 200 : 503, { ready: Boolean(year) });
    if (req.method === 'GET') return staticFile(req, res);
    send(res, 405, { error: 'Inte tillåtet.' });
  } catch (e) {
    log('error:', e.message);
    if (!res.headersSent) send(res, 500, { error: 'Något gick fel.' });
  }
});

server.listen(PORT, () => log(`listening on ${PORT}${DEMO ? ' (demo data)' : ''}`));
// Without figures the page is empty, so the first time is tried again until it works.
async function firstRefresh() {
  try { await refresh(); scheduleRefresh(); }
  catch (e) { log('first refresh failed, trying again in five minutes:', e.message); setTimeout(firstRefresh, 300000); }
}
firstRefresh();
