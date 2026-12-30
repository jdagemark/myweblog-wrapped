// Airfield names as they are written in the flight log, and where the fields are.
// Positions come from the open OurAirports list. The home field, other spellings and
// fields that are not in the list come from the club's settings.
import fs from 'node:fs';
import path from 'node:path';
import { fieldName } from './club.mjs';

const AIRPORTS_URL = 'https://davidmegginson.github.io/ourairports-data/airports.csv';

const countries = new Intl.DisplayNames(['sv'], { type: 'region' });
export function countryName(code) {
  try { return countries.of(code); } catch { return code; }
}

// Turns a name from the flight log into the field it means. Unknown names are kept as written.
export const normaliser = club => raw => {
  const name = fieldName(raw);
  if (!name) return null;
  return club.aliases[name] ?? name;
};

// Every field the flights mention, and the home field.
export function fieldsIn(flights, club) {
  const normalise = normaliser(club);
  return new Set([club.home.code, ...flights.flatMap(f => [f.departure?.airport?.icao, f.arrival?.airport?.icao].map(normalise))].filter(Boolean));
}

// The OurAirports list, kept in dir for a week. Without a dir it is only fetched.
export async function airports(wanted, dir, log = () => {}) {
  const file = dir && path.join(dir, 'airports.csv');
  const kept = file && fs.existsSync(file);
  let text = null;
  if (!kept || Date.now() - fs.statSync(file).mtimeMs > 7 * 86400000) {
    try {
      const res = await fetch(AIRPORTS_URL, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      text = await res.text();
      if (file) fs.writeFileSync(file, text);
    } catch (e) { log('airport list not fetched:', e.message); }
  }
  if (text === null && kept) text = fs.readFileSync(file, 'utf8');
  return text === null ? {} : parseAirports(text, wanted);
}

// Reads the OurAirports CSV text and keeps only the fields asked for.
export function parseAirports(csvText, wanted) {
  const found = {};
  const lines = csvText.split('\n');
  const head = splitCsv(lines[0]);
  const col = n => head.indexOf(n);
  const [ident, gps, icao, name, lat, lon, country] =
    ['ident', 'gps_code', 'icao_code', 'name', 'latitude_deg', 'longitude_deg', 'iso_country'].map(col);
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const r = splitCsv(lines[i]);
    for (const code of [r[icao], r[gps], r[ident]]) {
      if (code && wanted.has(code) && !found[code]) {
        found[code] = { name: r[name], country: r[country], lat: Number(r[lat]), lon: Number(r[lon]) };
      }
    }
  }
  return found;
}

function splitCsv(line) {
  const out = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur.replace(/\r$/, ''));
  return out;
}

// Looks a normalised name up: the club's own table first, then the OurAirports fields.
export const makeLookup = (airports, club) => code => club.own[code] ?? airports[code] ?? null;

// Straight-line distance in km between two positions.
export function distanceKm(a, b) {
  const rad = d => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
