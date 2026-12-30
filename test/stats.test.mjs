import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { calculate as calculateFor } from '../server/stats.mjs';
import { normaliser, makeLookup, parseAirports, distanceKm } from '../server/airfields.mjs';
import { loadClub } from '../server/club.mjs';
import { sunsetUtc } from '../server/sun.mjs';
import { sessions, readCookie } from '../server/session.mjs';
import { demoYear } from '../server/demo.mjs';

const club = loadClub(fileURLToPath(new URL('./club.json', import.meta.url)));
const HOME = club.home.code;
const normalise = normaliser(club);
const calculate = input => calculateFor({ club, ...input });
const airports = { ESSV: { name: 'Visby', country: 'SE', lat: 57.663, lon: 18.346 }, EKRN: { name: 'Rønne', country: 'DK', lat: 55.063, lon: 14.76 } };
const lookup = makeLookup(airports, club);

let id = 0;
function flight({ pilot, instructor = null, type = 'PRIVAT', minutes = 30, landings = 1, dep = 'ÄNGSHOLM', arr = dep, date = '2026-06-10', solo = null, takeoff = '10:00' }) {
  return {
    id: ++id, date, object: { registration: 'SE-ABC' }, flight_type: { name: type },
    departure: { airport: { icao: dep }, takeoff_at: `${date}T${takeoff}:00Z` },
    arrival: { airport: { icao: arr }, landing_utc: null },
    pilot, instructor, is_solo_instruction: solo,
    totals: { airborne_minutes: minutes }, number_of_flights: landings,
  };
}
const A = { id: 1, name: 'Anna Andersson' };
const B = { id: 2, name: 'Bo Berg' };
const C = { id: 3, name: 'Cia Carlsson' };

test('home field names are one field, other names stay as written', () => {
  for (const n of ['ÄNGSHOLM', 'angs', 'ÄNGS', ' Ängsholm ']) assert.equal(normalise(n), HOME);
  assert.equal(normalise('visby'), 'ESSV');
  assert.equal(normalise('Ängen'), 'STORA ÄNGEN');
  assert.equal(normalise('NÅGONSTANS'), 'NÅGONSTANS');
  assert.ok(lookup('STORA ÄNGEN'));
  assert.equal(normalise('ESSV'), 'ESSV');
  assert.equal(normalise(''), null);
});

test('airport list is read from CSV, quotes included', () => {
  const csv = 'id,"ident","type","name","latitude_deg","longitude_deg","iso_country","gps_code","icao_code"\n1,"ESSV","small","Visby, Gotland",57.7,18.3,"SE","ESSV","ESSV"\n';
  const r = parseAirports(csv, new Set(['ESSV']));
  assert.deepEqual(r.ESSV, { name: 'Visby, Gotland', country: 'SE', lat: 57.7, lon: 18.3 });
});

test('distance Ängsholm to Visby is about 246 km', () => {
  const d = distanceKm(lookup(HOME), lookup('ESSV'));
  assert.ok(d > 240 && d < 252, String(d));
});

test('sunset in Ängsholm at midsummer is around 22 local time', () => {
  const s = new Date(sunsetUtc('2026-06-21', 59, 15));
  assert.equal(s.getUTCHours(), 20); // 22 in Swedish summer time
});

test('flight time, landings and places; instructor time is not pilot time', () => {
  const flights = [
    flight({ pilot: A, minutes: 60, landings: 3 }),
    flight({ pilot: A, minutes: 30, landings: 1 }),
    flight({ pilot: B, instructor: C, type: 'SKOLNING', minutes: 45, landings: 6 }),
    flight({ pilot: C, type: 'TEKNISK', minutes: 15, landings: 1 }),
  ];
  const r = calculate({ flights, transactions: [], asOf: '2026-12-29', lookup });
  assert.equal(r.club.hours, 2.5);
  assert.equal(r.club.landings, 11);
  assert.equal(r.club.pilots, 3);
  const a = r.personal(1, 'Anna Andersson');
  assert.equal(a.name, 'Anna');
  assert.equal(a.time.hours, 1);
  assert.equal(a.time.minutes, 30);
  assert.deepEqual([a.time.place, a.time.of], [1, 3]);
  const c = r.personal(3, 'Cia');
  assert.equal(c.time.hours * 60 + c.time.minutes, 15, 'technical flights count, instructor time does not');
  assert.equal(c.profile.key, 'instructor');
  const b = r.personal(2, 'Bo');
  assert.ok(b.student);
  assert.equal(b.student[0].value, 0.8);
});

test('equal values share a place and share an award', () => {
  const flights = [flight({ pilot: A, minutes: 40 }), flight({ pilot: B, minutes: 40 }), flight({ pilot: C, minutes: 20 })];
  const r = calculate({ flights, transactions: [], asOf: '2026-12-29', lookup });
  assert.equal(r.personal(1).time.place, 1);
  assert.equal(r.personal(2).time.place, 1);
  assert.equal(r.personal(3).time.place, 3);
  const most = r.club.chapters[0].awards.find(x => x.id === 'most-hours');
  assert.deepEqual(most.winners, ['Anna Andersson', 'Bo Berg']);
});

test('awards nobody qualifies for are left out', () => {
  const r = calculate({ flights: [flight({ pilot: A })], transactions: [], asOf: '2026-12-29', lookup });
  const ids = r.club.chapters.flatMap(ch => ch.awards.map(a => a.id));
  assert.ok(!ids.includes('instructor'));
  assert.ok(!ids.includes('longest-leg'));
  assert.ok(!r.club.chapters.some(ch => ch.id === 'school'));
});

test('away fields, countries, longest leg and fields without position', () => {
  const flights = [
    flight({ pilot: A, dep: 'ANGS', arr: 'EKRN', minutes: 120 }),
    flight({ pilot: B, dep: 'ÄNGSHOLM', arr: 'NÅGONSTANS' }),
  ];
  const r = calculate({ flights, transactions: [], asOf: '2026-12-29', lookup });
  assert.equal(r.club.countries, 2);
  assert.deepEqual(r.club.withoutPosition, ['NÅGONSTANS']);
  const leg = r.club.chapters.find(c => c.id === 'destinations').awards.find(a => a.id === 'longest-leg');
  assert.deepEqual(leg.winners, ['Anna Andersson']);
  assert.ok(leg.value > 200);
});

test('costs: own net of flight charges only, per hour and club average', () => {
  const f1 = flight({ pilot: A, minutes: 60 });
  const f2 = flight({ pilot: B, minutes: 30 });
  const transactions = [
    { flightlog_id: f1.id, user: { id: 1 }, amount: -1000 },
    { flightlog_id: f2.id, user: { id: 2 }, amount: -600 },
    { flightlog_id: null, user: { id: 1 }, amount: 5000 }, // a payment, not a charge
  ];
  const r = calculate({ flights: [f1, f2], transactions, asOf: '2026-12-29', lookup });
  const a = r.personal(1);
  assert.equal(a.cost.amount, 1000);
  assert.equal(a.cost.perHour, 1000);
  assert.equal(a.cost.perMonth, 83);
  assert.equal(r.club.cost, 1600);
  assert.equal(r.club.costPerHour, 1067);
});

test('without transactions there are no costs at all', () => {
  const r = calculate({ flights: [flight({ pilot: A })], transactions: [], asOf: '2026-12-29', lookup });
  assert.equal(r.club.cost, null);
  assert.equal(r.personal(1).cost, null);
});

test('a member without flights gets a short answer, with instructor hours if any', () => {
  const r = calculate({ flights: [flight({ pilot: A, instructor: B, minutes: 90 })], transactions: [], asOf: '2026-12-29', lookup });
  assert.deepEqual(r.personal(99, 'Nils Ny'), { name: 'Nils', flew: false, instructorHours: 0 });
  assert.deepEqual(r.personal(2, 'Bo Berg'), { name: 'Bo', flew: false, instructorHours: 1.5 });
  assert.equal(r.club.pilots, 1);
});

test('comeback pilot: biggest increase since last year, school flights left out', () => {
  const previous = [flight({ pilot: A, minutes: 60, date: '2025-05-01' }), flight({ pilot: B, minutes: 30, date: '2025-05-01' })];
  const flights = [
    flight({ pilot: A, minutes: 90 }),                       // +30 min
    flight({ pilot: B, minutes: 120 }),                      // +90 min
    flight({ pilot: C, type: 'SKOLNING', minutes: 600 }),    // school only: not counted
  ];
  const r = calculate({ flights, previous, transactions: [], asOf: '2026-12-29', lookup });
  const cb = r.club.chapters[0].awards.find(a => a.id === 'comeback');
  assert.deepEqual(cb.winners, ['Bo Berg']);
  assert.equal(cb.value, 1.5);
  const none = calculate({ flights, transactions: [], asOf: '2026-12-29', lookup });
  assert.ok(!none.club.chapters[0].awards.some(a => a.id === 'comeback'), 'no award without last year');
});

test('comparison with last year', () => {
  const previous = [flight({ pilot: A, minutes: 30, date: '2025-05-01' })];
  const r = calculate({ flights: [flight({ pilot: A, minutes: 90 })], previous, transactions: [], asOf: '2026-12-29', lookup });
  assert.deepEqual(r.personal(1).compare.hours, [0.5, 1.5]);
});

test('early take-offs count before 08.00 local time', () => {
  const r = calculate({ flights: [flight({ pilot: A, takeoff: '07:45' }), flight({ pilot: A, takeoff: '08:00' })], transactions: [], asOf: '2026-12-29', lookup });
  const early = r.club.chapters.find(c => c.id === 'habits').awards.find(a => a.id === 'early');
  assert.equal(early.value, 1);
});

test('the demo year calculates without errors', () => {
  const { flights, transactions } = demoYear(2026, club);
  const r = calculate({ flights, transactions, previous: demoYear(2025, club).flights, asOf: '2026-12-29', lookup });
  assert.ok(r.club.flights > 100);
  assert.ok(r.personal(1).flew);
});

test('sessions: signed, expire, and reject changes', () => {
  const s = sessions('secret');
  const v = s.create({ id: 5, name: 'Eva' }, 0);
  assert.deepEqual(s.read(v, 1000), { id: 5, name: 'Eva' });
  assert.equal(s.read(v, 31 * 86400000), null);
  const [data, mac] = v.split('.');
  const forged = Buffer.from(JSON.stringify({ id: 6, name: 'X', exp: 9e15 })).toString('base64url');
  assert.equal(s.read(`${forged}.${mac}`, 1000), null);
  assert.equal(sessions('other').read(v, 1000), null);
  assert.equal(readCookie(`a=1; wrapped_session=${data}.${mac}`), v);
});

test('usage: logins and one visit per member and day, summed up with names', async () => {
  const { recorder, readUsage, summarise, report } = await import('../server/usage.mjs');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const file = `${fs.mkdtempSync(`${os.tmpdir()}/usage-`)}/usage.jsonl`;
  let t = new Date('2026-12-29T10:00:00Z');
  const u = recorder(file, () => t);
  u.login({ id: 1, name: 'Anna Andersson' });
  u.visit({ id: 1, name: 'Anna Andersson' }); // same day as the login: not recorded again
  u.visit({ id: 2, name: 'Bo Berg' });
  u.visit({ id: 2, name: 'Bo Berg' });
  t = new Date('2026-12-30T10:00:00Z');
  u.visit({ id: 1, name: 'Anna Andersson' });
  const entries = readUsage(fs.readFileSync(file, 'utf8') + 'not json\n');
  assert.equal(entries.length, 3);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('password'));
  const s = summarise(entries, 10);
  assert.equal(s.members, 2);
  assert.equal(s.logins, 1);
  assert.deepEqual(s.days, [{ day: '2026-12-29', logins: 1, members: 2 }, { day: '2026-12-30', logins: 0, members: 1 }]);
  assert.deepEqual(s.people[0], { name: 'Anna Andersson', first: '2026-12-29', last: '2026-12-30', logins: 1, days: 2 });
  assert.match(report(s), /2 of 10 active members \(20 %\)/);
});

test('usage: lines older than 90 days are deleted, the rest is kept', async () => {
  const { recorder, readUsage } = await import('../server/usage.mjs');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const file = `${fs.mkdtempSync(`${os.tmpdir()}/usage-`)}/usage.jsonl`;
  let t = new Date('2026-12-29T10:00:00Z');
  const u = recorder(file, () => t);
  u.prune(); // no file yet
  u.login({ id: 1, name: 'Anna Andersson' });
  t = new Date('2027-02-01T10:00:00Z');
  u.visit({ id: 2, name: 'Bo Berg' });
  u.prune();
  assert.equal(readUsage(fs.readFileSync(file, 'utf8')).length, 2);
  t = new Date('2027-04-01T10:00:00Z');
  u.prune();
  assert.deepEqual(readUsage(fs.readFileSync(file, 'utf8')).map(e => e.name), ['Bo Berg']);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});
