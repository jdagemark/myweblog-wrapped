// The club's own settings, from club.json: names, home field, flight types and colours.
// Everything is checked when the server starts. See docs/club-settings.md.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const CLUB_FILE = process.env.CLUB_FILE ?? fileURLToPath(new URL('../club.json', import.meta.url));

// Which of myWebLog's totals is the flight time, and how the page explains it.
export const FLIGHT_TIMES = {
  airborne: 'från start till landning',
  block: 'från block till block',
  tach: 'med flygplanets tach-mätare',
  hobbs: 'med flygplanets Hobbs-mätare',
};
export const LANDINGS = ['number_of_flights', 'none'];
const COLOURS = { night: '#0e1a2b', ink: '#0e1a2b', sign: '#ffc20e', grass: '#2e6b3c', sock: '#ff6a1a', paper: '#f4efe4' };

const defaultTexts = ({ title, short, home }) => ({
  lead: 'Ditt flygår och klubbens höjdpunkter.',
  gate: short,
  board: title,
  nextChapter: 'Nu tar vi en titt på hela klubbens flygår.',
  destinations: `Bortom ${home.name}`,
  homeAward: 'Hemmakär',
  homeAwardHow: 'Flest flygpass som började och slutade på hemmafältet.',
  homeProfile: 'Hemmapiloten',
  homeProfileText: 'Varför åka bort när utsikten är bäst hemma?',
  homeProfileLabel: 'pass på hemmafältet',
});

export const fieldName = s => String(s ?? '').trim().toUpperCase();
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim() !== '';

// Checks the settings and fills in what is left out. Reports every mistake at once.
export function parseClub(raw) {
  const wrong = [];
  const known = (o, keys, where) => {
    for (const k of Object.keys(o)) if (!keys.includes(k)) wrong.push(`${where}${k} is not a setting. Known: ${keys.join(', ')}`);
  };
  const object = (v, name) => {
    if (v === undefined) return {};
    if (isObject(v)) return v;
    wrong.push(`${name} must be an object, { … }`);
    return {};
  };
  const names = (v, name) => {
    if (v === undefined) return [];
    if (Array.isArray(v) && v.every(isText)) return v.map(fieldName);
    wrong.push(`${name} must be a list of names, for example ["ABC"]`);
    return [];
  };
  const choice = (v, name, options) => {
    if (v === undefined) return options[0];
    if (!options.includes(v)) wrong.push(`${name} must be one of: ${options.join(', ')}`);
    return v;
  };
  const position = (f, name, required) => {
    if (!required && f.lat === undefined && f.lon === undefined && f.country === undefined) return null;
    const ok = (v, max) => typeof v === 'number' && Math.abs(v) <= max;
    if (!ok(f.lat, 90) || !ok(f.lon, 180)) wrong.push(`${name} needs lat and lon as numbers, for example 59.0 and 15.0`);
    if (!/^[A-Z]{2}$/.test(f.country ?? '')) wrong.push(`${name} needs country as two capital letters, for example "SE"`);
    return { name: f.name, country: f.country, lat: f.lat, lon: f.lon };
  };

  if (!isObject(raw)) throw new Error('The club settings must be an object, { … }');
  known(raw, ['club', 'title', 'short', 'home', 'fields', 'aliases', 'flightTypes', 'flightTime', 'landings', 'timeZone', 'colours', 'texts', 'recordUsage', 'usageNotice'], '');
  if (!isText(raw.club)) wrong.push('club is missing: the name of the club');
  for (const k of ['recordUsage', 'usageNotice']) if (raw[k] !== undefined && typeof raw[k] !== 'boolean') wrong.push(`${k} must be true or false`);
  for (const k of ['title', 'short']) if (raw[k] !== undefined && !isText(raw[k])) wrong.push(`${k} must be a text`);

  const own = {};
  const aliases = {};
  const alias = (from, to) => {
    if (aliases[from] && aliases[from] !== to) wrong.push(`${from} is given as both ${aliases[from]} and ${to}`);
    aliases[from] = to;
  };

  const h = object(raw.home, 'home');
  known(h, ['code', 'name', 'country', 'lat', 'lon', 'aliases'], 'home.');
  if (!isText(h.code)) wrong.push('home.code is missing: the home field as it is written in the flight log');
  if (!isText(h.name)) wrong.push('home.name is missing: the home field\'s name on the page');
  const home = { code: fieldName(h.code), name: h.name };
  const homePosition = position(h, 'home', false);
  if (homePosition) own[home.code] = homePosition;
  for (const a of names(h.aliases, 'home.aliases')) alias(a, home.code);

  for (const [key, value] of Object.entries(object(raw.fields, 'fields'))) {
    const f = object(value, `fields.${key}`);
    known(f, ['name', 'country', 'lat', 'lon', 'aliases'], `fields.${key}.`);
    if (!isText(f.name)) wrong.push(`fields.${key} needs a name`);
    own[fieldName(key)] = position(f, `fields.${key}`, true);
    for (const a of names(f.aliases, `fields.${key}.aliases`)) alias(a, fieldName(key));
  }
  for (const [from, to] of Object.entries(object(raw.aliases, 'aliases'))) {
    if (isText(to)) alias(fieldName(from), fieldName(to)); else wrong.push(`aliases.${from} must be the name of a field`);
  }
  for (const [from, to] of Object.entries(aliases)) {
    if (aliases[to] && aliases[to] !== to) wrong.push(`${from} points to ${to}, which is itself another name for ${aliases[to]}`);
  }

  const t = object(raw.flightTypes, 'flightTypes');
  known(t, ['school', 'intro', 'ignore'], 'flightTypes.');
  const flightTypes = Object.fromEntries(['school', 'intro', 'ignore'].map(k => [k, names(t[k], `flightTypes.${k}`)]));

  const timeZone = raw.timeZone ?? 'Europe/Stockholm';
  try { new Intl.DateTimeFormat('sv-SE', { timeZone }); } catch { wrong.push('timeZone is not known. Example: "Europe/Stockholm"'); }

  const colours = object(raw.colours, 'colours');
  known(colours, Object.keys(COLOURS), 'colours.');
  for (const [k, v] of Object.entries(colours)) if (!/^#[0-9a-f]{6}$/i.test(v)) wrong.push(`colours.${k} must look like "#0e1a2b"`);

  const title = raw.title ?? raw.club;
  const base = { club: raw.club, title, short: raw.short ?? home.name, home };
  const standard = defaultTexts(base);
  const texts = object(raw.texts, 'texts');
  known(texts, Object.keys(standard), 'texts.');
  for (const [k, v] of Object.entries(texts)) if (!isText(v)) wrong.push(`texts.${k} must be a text`);

  const settings = {
    ...base, own, aliases, flightTypes, timeZone,
    flightTime: choice(raw.flightTime, 'flightTime', Object.keys(FLIGHT_TIMES)),
    landings: choice(raw.landings, 'landings', LANDINGS),
    recordUsage: raw.recordUsage ?? false,
    usageNotice: raw.usageNotice ?? true,
    colours: { ...COLOURS, ...colours },
    texts: { ...standard, ...texts },
  };
  if (wrong.length) throw new Error(`Mistakes in the club settings:\n${wrong.map(w => `  - ${w}`).join('\n')}`);
  return settings;
}

export function loadClub(file = CLUB_FILE) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`The club settings in ${file} cannot be read: ${e.message}`); }
  return parseClub(raw);
}

// Today's date in the club's time zone, as YYYY-MM-DD.
export const todayIn = (timeZone, now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(now);

// The year to sum up when none is given: this year from November, otherwise last year.
export function defaultYear(today) {
  const [y, m] = today.split('-').map(Number);
  return m >= 11 ? y : y - 1;
}
