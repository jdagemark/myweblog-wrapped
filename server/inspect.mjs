// Compares what a club logs in myWebLog with its settings, and says what to change.
// Pure: no network. Only totals and field names come out, never a member's name.
import { normaliser, fieldsIn } from './airfields.mjs';
import { FLIGHT_TIMES, fieldName } from './club.mjs';
import { counts } from './stats.mjs';

const tally = list => {
  const m = new Map();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};

// Settings to start from, when a club has none yet.
export function suggest(organization, flights) {
  const l = organization?.location ?? {};
  const logged = tally(flights.map(f => fieldName(f.departure?.airport?.icao)).filter(Boolean));
  const code = logged[0]?.[0] ?? l.reference_icao ?? 'HOME';
  const home = { code, name: flights.find(f => fieldName(f.departure?.airport?.icao) === code)?.departure.airport.name || code };
  // myWebLog's position is only used when it is about the same field.
  if (fieldName(l.reference_icao) === code && l.latitude != null && l.longitude != null && l.country_code) {
    Object.assign(home, { country: l.country_code, lat: l.latitude, lon: l.longitude });
  }
  const types = tally(flights.map(f => fieldName(f.flight_type?.name)).filter(Boolean)).map(([n]) => n);
  return {
    club: organization?.name ?? 'The name of the club',
    home,
    flightTypes: { school: types.filter(n => /SKOL|ELEV|UTBILD/.test(n)), intro: types.filter(n => /INTRO|PROVA/.test(n)), ignore: [] },
    timeZone: l.timezone ?? 'Europe/Stockholm',
  };
}

export function inspect({ flights: all, flightTypes = [], club, lookup }) {
  const lines = [];
  const problems = [];
  const say = (...l) => lines.push(...l);
  const flights = all.filter(counts(club));
  const percent = n => (flights.length ? `${Math.round((n / flights.length) * 100)} %` : '-');
  const filled = value => flights.filter(f => value(f) !== null && value(f) !== undefined).length;

  say(`Flight log entries: ${all.length}, of which ${flights.length} count`);
  const simulators = all.filter(f => f.is_simulator === true).length;
  if (simulators) say(`  ${simulators} simulator sessions are left out`);
  if (!flights.length) { problems.push('There are no flights to sum up. Check the year, and that the token may read flight logs.'); return { lines, problems }; }
  const noPilot = flights.filter(f => !f.pilot).length;
  if (noPilot) problems.push(`${noPilot} flights have no pilot. They count for the club, but for no member.`);

  say('', 'Flight types');
  const { school, intro, ignore } = club.flightTypes;
  const used = new Map(tally(all.map(f => fieldName(f.flight_type?.name) || '(none)')));
  for (const [name, n] of used) {
    const as = ignore.includes(name) ? 'left out' : [school.includes(name) && 'school', intro.includes(name) && 'introduction'].filter(Boolean).join(' and ') || 'ordinary flight';
    say(`  ${String(n).padStart(5)}  ${name}: ${as}`);
  }
  const existing = new Set([...used.keys(), ...flightTypes.map(t => fieldName(t.name))]);
  const unused = [...existing].filter(n => n && !used.has(n));
  if (unused.length) say(`  Not used this year: ${unused.join(', ')}`);
  for (const [k, list] of Object.entries(club.flightTypes)) {
    for (const n of list) if (!existing.has(n)) problems.push(`flightTypes.${k} has "${n}", which is not a flight type in this club.`);
  }
  if (!school.some(n => used.has(n))) problems.push('No flights count as school flights. If the club has a school, add its flight types to flightTypes.school.');

  say('', 'Flight time');
  const time = Object.fromEntries(Object.keys(FLIGHT_TIMES).map(k => [k, flights.filter(f => (f.totals?.[`${k}_minutes`] ?? f.totals?.[k] ?? 0) > 0).length]));
  for (const [k, n] of Object.entries(time)) say(`  ${k.padEnd(9)} filled in on ${percent(n)}${k === club.flightTime ? '  <- used' : ''}`);
  const best = Object.entries(time).sort((a, b) => b[1] - a[1])[0];
  const chosen = time[club.flightTime];
  if (chosen < flights.length * 0.95) {
    problems.push(`${flights.length - chosen} flights have no ${club.flightTime} time and count as 0 minutes.${best[1] > chosen ? ` "flightTime": "${best[0]}" is filled in more often.` : ''}`);
  }

  say('', 'Landings (myWebLog\'s number_of_flights)');
  const several = flights.filter(f => f.number_of_flights > 1).length;
  const zero = flights.filter(f => !(f.number_of_flights > 0)).length;
  say(`  ${flights.reduce((s, f) => s + (f.number_of_flights ?? 0), 0)} in all. More than one on ${percent(several)} of the flights, none on ${percent(zero)}`);
  if (club.landings === 'none') say('  Landings are not shown on the page');
  else if (!several) problems.push('No flight has more than one landing, so number_of_flights is probably not used for landings here. Then set "landings": "none".');
  else if (zero > flights.length * 0.05) problems.push(`${zero} flights have no landings filled in.`);

  say('', 'Times of day');
  const takeoff = filled(f => f.departure?.takeoff_at ?? f.departure?.blockoff_at);
  const landing = filled(f => f.arrival?.landing_at ?? f.arrival?.landing_utc ?? f.arrival?.blockon_at ?? f.arrival?.blockon_utc);
  say(`  take-off on ${percent(takeoff)}, landing on ${percent(landing)}`);
  if (Math.min(takeoff, landing) < flights.length * 0.95) problems.push('Some flights have no clock times. They are left out of the awards for early take-offs and sunset landings.');

  say('', 'Airfields');
  const normalise = normaliser(club);
  const visits = tally(flights.flatMap(f => [f.departure?.airport?.icao, f.arrival?.airport?.icao].map(normalise)).filter(Boolean));
  const fields = fieldsIn(flights, club);
  const home = visits.find(([c]) => c === club.home.code)?.[1] ?? 0;
  say(`  ${visits.length} fields. Home field ${club.home.code}: ${home} departures and arrivals`);
  if (!home) problems.push(`The home field ${club.home.code} is not in the flight log. Is home.code written as in the log? Most used: ${visits.slice(0, 3).map(([c]) => c).join(', ')}.`);
  else if (visits[0][0] !== club.home.code) problems.push(`${visits[0][0]} is used more than the home field ${club.home.code}. Is home.code right?`);
  if (!lookup(club.home.code)) problems.push(`The home field ${club.home.code} has no position. Add home.lat, home.lon and home.country.`);
  const unknown = visits.filter(([c]) => fields.has(c) && c !== club.home.code && !lookup(c));
  if (unknown.length) {
    say('  Without a position:', ...unknown.map(([c, n]) => `  ${String(n).padStart(5)}  ${c}`));
    problems.push(`${unknown.length} fields have no position, and are left out of distances. Add other spellings to aliases, and fields missing from OurAirports to fields.`);
  }
  return { lines, problems };
}
