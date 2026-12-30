// Who uses the Wrapped: each login, and at most one visit per member and day, as one line
// each in /data/usage.jsonl. Time, member id and name only: never a password or an address.
// Only when the club has turned on recordUsage. Read with server/usage-report.mjs.
import fs from 'node:fs';
import { todayIn } from './club.mjs';

// Lines are deleted after this many days.
export const KEEP_DAYS = 90;

export function recorder(file, now = () => new Date(), timeZone = 'Europe/Stockholm') {
  const dayOf = d => todayIn(timeZone, d);
  const seen = new Set();
  const write = (kind, user) => {
    const at = now();
    fs.appendFileSync(file, JSON.stringify({ at: at.toISOString(), kind, id: user.id, name: user.name }) + '\n', { mode: 0o600 });
  };
  return {
    login(user) {
      write('login', user);
      seen.add(`${dayOf(now())}:${user.id}`);
    },
    visit(user) {
      const key = `${dayOf(now())}:${user.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      write('visit', user);
    },
    // Deletes what is too old. Runs at the start and every night.
    prune() {
      if (!fs.existsSync(file)) return;
      const oldest = new Date(now() - KEEP_DAYS * 86400000).toISOString();
      const all = readUsage(fs.readFileSync(file, 'utf8'));
      const keep = all.filter(e => e.at >= oldest);
      if (keep.length === all.length) return;
      // Replaced in one step, so that nothing is lost if it is interrupted.
      fs.writeFileSync(`${file}.new`, keep.map(e => JSON.stringify(e) + '\n').join(''), { mode: 0o600 });
      fs.renameSync(`${file}.new`, file);
      const today = dayOf(now());
      for (const key of seen) if (!key.startsWith(today)) seen.delete(key);
    },
  };
}

export function readUsage(text) {
  return text.split('\n').filter(Boolean).flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

// Members who used it, logins and visitors per day, and each member's first and last day.
export function summarise(entries, activeMembers = null, timeZone = 'Europe/Stockholm') {
  const dayOf = d => todayIn(timeZone, d);
  const members = new Map();
  const days = new Map();
  let logins = 0;
  for (const e of entries) {
    const day = dayOf(new Date(e.at));
    if (e.kind === 'login') logins++;
    const d = days.get(day) ?? { logins: 0, members: new Set() };
    if (e.kind === 'login') d.logins++;
    d.members.add(e.id);
    days.set(day, d);
    const m = members.get(e.id) ?? { name: e.name, first: day, last: day, logins: 0, days: new Set() };
    m.name = e.name ?? m.name;
    m.last = day > m.last ? day : m.last;
    m.first = day < m.first ? day : m.first;
    if (e.kind === 'login') m.logins++;
    m.days.add(day);
    members.set(e.id, m);
  }
  return {
    members: members.size,
    activeMembers,
    logins,
    days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => ({ day, logins: d.logins, members: d.members.size })),
    people: [...members.values()]
      .map(m => ({ name: m.name, first: m.first, last: m.last, logins: m.logins, days: m.days.size }))
      .sort((a, b) => a.name.localeCompare(b.name, 'sv')),
  };
}

export function report(s) {
  const lines = [];
  const share = s.activeMembers ? ` of ${s.activeMembers} active members (${Math.round((s.members / s.activeMembers) * 100)} %)` : '';
  lines.push(`Members who have opened the Wrapped: ${s.members}${share}`);
  lines.push(`Logins: ${s.logins}`);
  lines.push('', `  ${'Day'.padEnd(10)}  ${'logins'.padStart(6)}  ${'members'.padStart(7)}`);
  for (const d of s.days) lines.push(`  ${d.day}  ${String(d.logins).padStart(6)}  ${String(d.members).padStart(7)}`);
  lines.push('', `  ${'Member'.padEnd(28)} ${'first'.padEnd(10)}  ${'last'.padEnd(10)}  ${'days'.padStart(4)}  ${'logins'.padStart(6)}`);
  for (const p of s.people) {
    lines.push(`  ${p.name.padEnd(28).slice(0, 28)} ${p.first}  ${p.last}  ${String(p.days).padStart(4)}  ${String(p.logins).padStart(6)}`);
  }
  if (!s.people.length) lines.push('  Nobody yet.');
  return lines.join('\n');
}
