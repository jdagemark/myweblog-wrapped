// The club settings, and that the calculations and the check follow them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseClub, loadClub, defaultYear } from '../server/club.mjs';
import { calculate } from '../server/stats.mjs';
import { makeLookup } from '../server/airfields.mjs';
import { inspect, suggest } from '../server/inspect.mjs';
import { renderPage } from '../server/page.mjs';
import { clockToUtc } from '../server/sun.mjs';
import { demoYear } from '../server/demo.mjs';

const RAW = { club: 'Testklubben', home: { code: 'ESXX', name: 'Testfältet', country: 'SE', lat: 59, lon: 15 }, flightTypes: { school: ['Skolflyg DK'], intro: ['Prova på'], ignore: ['Bogsering'] } };
const club = parseClub(RAW);
const lookup = makeLookup({ ESSV: { name: 'Visby', country: 'SE', lat: 57.663, lon: 18.346 } }, club);
const A = { id: 1, name: 'Anna Andersson' };
let id = 0;
const flight = (over = {}) => ({
  id: ++id, date: '2026-06-10', object: { registration: 'SE-ABC' }, flight_type: { name: 'Privat' }, is_simulator: false,
  departure: { airport: { icao: 'ESXX' }, takeoff_at: '2026-06-10T10:00:00Z' }, arrival: { airport: { icao: 'ESXX' }, landing_at: '2026-06-10T11:00:00Z' },
  pilot: A, instructor: null, is_solo_instruction: null, totals: { airborne_minutes: 50, block_minutes: 60 }, number_of_flights: 2, ...over,
});
const sum = (flights, c = club, previous = []) => calculate({ flights, previous, transactions: [], asOf: '2026-12-29', lookup, club: c });

test('the settings in the repository are right', () => {
  for (const name of ['club.example.json', 'club.json']) {
    const file = fileURLToPath(new URL(`../${name}`, import.meta.url));
    if (name === 'club.example.json' || fs.existsSync(file)) loadClub(file);
  }
});

test('usage is not recorded unless turned on, and then the login page says so', () => {
  const notice = over => JSON.parse(renderPage('{{site}}', parseClub({ ...RAW, ...over }), 2026)).usageNotice;
  assert.equal(club.recordUsage, false);
  assert.equal(notice({}), false);
  assert.equal(notice({ recordUsage: true }), true);
  assert.equal(notice({ recordUsage: true, usageNotice: false }), false);
  assert.throws(() => parseClub({ ...RAW, recordUsage: 'no' }), /true or false/);
});

test('what is left out gets a value, and the texts follow the home field', () => {
  assert.equal(club.title, 'Testklubben');
  assert.equal(club.short, 'Testfältet');
  assert.equal(club.flightTime, 'airborne');
  assert.equal(club.texts.destinations, 'Bortom Testfältet');
});

test('every mistake is reported at once', () => {
  assert.throws(() => parseClub({ home: { code: 'X', lat: '57' }, flightTyps: {}, flightTime: 'air', timeZone: 'Sverige', colours: { sign: 'red;}' }, fields: { Y: {} } }), e => {
    for (const part of ['club is missing', 'home.name', 'home needs lat', 'flightTyps is not a setting', 'flightTime must', 'timeZone', 'colours.sign', 'fields.Y needs a name']) assert.match(e.message, new RegExp(part));
    return true;
  });
  assert.throws(() => parseClub({ ...RAW, aliases: { A: 'B', B: 'C' } }), /itself another name/);
});

test('flight types are the club\'s own, whatever the case; ignored types and simulators do not count', () => {
  const r = sum([flight({ flight_type: { name: 'SKOLFLYG dk' } }), flight({ flight_type: { name: 'Prova på' } }),
    flight({ flight_type: { name: 'Bogsering' } }), flight({ is_simulator: true }), flight({ date: null })]);
  assert.equal(r.club.flights, 2);
  assert.equal(r.personal(1).student[1].value, 1);
  assert.ok(r.club.chapters.find(c => c.id === 'school').awards.some(a => a.id === 'intro'));
});

test('block time instead of airborne time', () => {
  const block = parseClub({ ...RAW, flightTime: 'block' });
  assert.equal(sum([flight()], block).club.hours, 1);
  assert.match(sum([flight()], block).club.chapters[0].intro, /block till block/);
});

test('a club without landings gets none anywhere', () => {
  const none = parseClub({ ...RAW, landings: 'none' });
  const flights = [flight(), flight({ flight_type: { name: 'Skolflyg DK' } })];
  const r = sum(flights, none, [flight({ date: '2025-06-10' })]);
  const me = r.personal(1);
  assert.equal(r.club.landings, null);
  assert.equal(me.flights.landings, null);
  assert.equal(me.compare.landings, null);
  assert.ok(!me.student.some(x => /Landningar/.test(x.title)));
  assert.ok(!r.club.chapters.flatMap(c => c.awards).some(a => /landings/.test(a.id)));
});

test('clock times become UTC, in summer and winter', () => {
  assert.equal(new Date(clockToUtc('2026-06-21T22:05:00Z', 'Europe/Stockholm')).toISOString(), '2026-06-21T20:05:00.000Z');
  assert.equal(new Date(clockToUtc('2026-12-21T15:05', 'Europe/Stockholm')).toISOString(), '2026-12-21T14:05:00.000Z');
});

test('a logbook kept in UTC: early take-offs are still in local time', () => {
  const at = t => flight({ clock_times: 'utc', departure: { airport: { icao: 'ESXX' }, takeoff_at: `2026-06-10T${t}:00Z` } });
  const early = sum([at('05:30'), at('06:30')]).club.chapters.find(c => c.id === 'habits').awards.find(a => a.id === 'early');
  assert.equal(early.value, 1); // 07.30 and 08.30 in Swedish summer time
});

test('a sunset landing is found from the local time alone', () => {
  const r = sum([flight({ arrival: { airport: { icao: 'ESXX' }, landing_at: '2026-06-21T22:05:00Z' }, date: '2026-06-21' })]);
  assert.ok(r.club.chapters.find(c => c.id === 'habits').awards.some(a => a.id === 'sunset'));
});

test('the check finds what to change, and prints no names', () => {
  const flights = [1, 2, 3].map(() => flight({ number_of_flights: 1, totals: { block_minutes: 60 }, arrival: { airport: { icao: 'Ängen' } } }));
  const { lines, problems } = inspect({ flights, flightTypes: [{ name: 'Prova på' }, { name: 'Bogsering' }], club, lookup });
  const text = problems.join('\n');
  for (const part of [/"SKOLFLYG DK", which is not/, /"flightTime": "block"/, /"landings": "none"/, /1 fields have no position/, /no clock times/]) assert.match(text, part);
  assert.match(lines.join('\n'), /ÄNGEN/);
  assert.ok(!`${text}${lines.join('')}`.includes('Anna'));
});

test('the check is content with the demo year', () => {
  const { flights } = demoYear(2026, club);
  const everywhere = c => lookup(c) ?? { name: c, country: 'SE', lat: 58, lon: 13 };
  assert.deepEqual(inspect({ flights, club: parseClub({ ...RAW, flightTypes: { school: ['Skolflyg DK'], intro: ['Prova på'] } }), lookup: everywhere }).problems, []);
});

test('suggested settings are valid, and use the position of the home field only', () => {
  const org = { name: 'Klubben', location: { reference_icao: 'ESXX', latitude: 59, longitude: 15, country_code: 'SE', timezone: 'Europe/Stockholm' } };
  const s = suggest(org, [flight({ flight_type: { name: 'Skolflyg DK' } })]);
  assert.deepEqual([s.home.code, s.home.lat, s.flightTypes.school], ['ESXX', 59, ['SKOLFLYG DK']]);
  parseClub(s);
  const other = suggest({ ...org, location: { ...org.location, reference_icao: 'ESSA' } }, [flight()]);
  assert.equal(other.home.lat, undefined);
  parseClub(other);
  parseClub(suggest({ name: null, location: null }, []));
});

test('the page is filled in, and a name cannot break out of it', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const page = renderPage(html, parseClub({ ...RAW, title: '</script><b>&', colours: { sign: '#123456' } }), 2027);
  assert.ok(!page.includes('{{') && !page.includes('<b>'));
  assert.match(page, /--sign:#123456/);
  assert.equal(JSON.parse(page.match(/id="site">(.*?)<\/script>/)[1]).title, '</script><b>&');
});

test('the year is the last one until November', () => {
  assert.deepEqual(['2026-12-30', '2027-01-05', '2027-10-31', '2027-11-01'].map(defaultYear), [2026, 2026, 2026, 2027]);
});
