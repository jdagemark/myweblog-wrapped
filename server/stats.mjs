// Turns a year of myWebLog data into the figures the page shows.
// Pure: no network, no clock. Everything comes in as arguments.
import { normaliser, distanceKm, countryName } from './airfields.mjs';
import { FLIGHT_TIMES, fieldName } from './club.mjs';
import { sunsetUtc, clockToUtc } from './sun.mjs';

const SUNSET_WINDOW_MIN = 30;
const EARLY_HOUR = 8;
const WINTER = [0, 1, 11];
const SUMMER = [5, 6, 7];

// One flight log entry from the API, in the shape the calculations use.
export function toFlight(f, club) {
  const normalise = normaliser(club);
  const kind = club.flightTime;
  const minutes = f.totals?.[`${kind}_minutes`] ?? Math.round((f.totals?.[kind] ?? 0) * 60);
  const type = fieldName(f.flight_type?.name);
  return {
    id: f.id,
    date: f.date,
    month: Number(f.date.slice(5, 7)) - 1,
    pilot: f.pilot ? { id: f.pilot.id, name: f.pilot.name } : null,
    instructor: f.instructor ? { id: f.instructor.id, name: f.instructor.name } : null,
    school: club.flightTypes.school.includes(type),
    intro: club.flightTypes.intro.includes(type),
    aircraft: f.object?.registration ?? '?',
    dep: normalise(f.departure?.airport?.icao),
    arr: normalise(f.arrival?.airport?.icao),
    minutes: minutes || 0,
    landings: club.landings === 'none' ? 0 : f.number_of_flights ?? 0,
    solo: f.is_solo_instruction === true,
    takeoffHour: takeoffHour(f, club),
    landingUtc: landingUtc(f, club),
  };
}

// Simulator sessions, entries without a date and the types the club leaves out are not flights here.
export const counts = club => f => Boolean(f.date) && f.is_simulator !== true && !club.flightTypes.ignore.includes(fieldName(f.flight_type?.name));

// The *_at times are what the logbook's clock showed: the airfield's local time, or UTC in some clubs.
// Clubs that only log block times get those instead.
function takeoffHour(f, club) {
  const d = f.departure ?? {};
  const clock = d.takeoff_at ?? d.blockoff_at;
  if (!clock) return null;
  if (f.clock_times !== 'utc') return Number(clock.slice(11, 13));
  return Number(new Intl.DateTimeFormat('sv-SE', { timeZone: d.time_zone ?? club.timeZone, hour: '2-digit', hourCycle: 'h23' }).format(Date.parse(clock)));
}

function landingUtc(f, club) {
  const a = f.arrival ?? {};
  const utc = a.landing_utc ?? (a.landing_at ? null : a.blockon_utc);
  if (utc) return Date.parse(utc);
  const clock = a.landing_at ?? a.blockon_at;
  if (!clock) return null;
  return f.clock_times === 'utc' ? Date.parse(clock) : clockToUtc(clock, a.time_zone ?? club.timeZone);
}

// Per member: every number the page needs, from the flights the member was the pilot on.
// Time as instructor is counted only as instructor time.
function perMember(flights, lookup, club) {
  const HOME = club.home.code;
  const m = new Map();
  const get = p => {
    if (!m.has(p.id)) {
      m.set(p.id, {
        id: p.id, name: p.name, minutes: 0, flights: 0, landings: 0, months: new Array(12).fill(0),
        aircraft: {}, awayFields: new Set(), countries: new Set(), homeFlights: 0, short: 0, longest: 0,
        early: 0, sunset: 0, maxLandings: 0, km: 0, longestLeg: null, extremes: {},
        instructorMinutes: 0, intro: 0, ownMinutes: 0,
        student: { minutes: 0, flights: 0, landings: 0, fields: new Set(), soloMinutes: 0 },
      });
    }
    return m.get(p.id);
  };
  for (const f of flights) {
    const arrPos = f.arr ? lookup(f.arr) : null;
    const depPos = f.dep ? lookup(f.dep) : null;
    const leg = depPos && arrPos && f.dep !== f.arr ? distanceKm(depPos, arrPos) : 0;
    let nearSunset = false;
    const pos = arrPos ?? lookup(HOME);
    if (f.landingUtc && pos) {
      const s = sunsetUtc(f.date, pos.lat, pos.lon);
      nearSunset = s !== null && Math.abs(f.landingUtc - s) <= SUNSET_WINDOW_MIN * 60000;
    }
    if (f.pilot) {
      const x = get(f.pilot);
      x.minutes += f.minutes;
      if (!f.school) x.ownMinutes += f.minutes;
      x.flights += 1;
      x.landings += f.landings;
      x.months[f.month] += f.minutes;
      x.aircraft[f.aircraft] = (x.aircraft[f.aircraft] ?? 0) + f.minutes;
      if (f.arr && f.arr !== HOME) x.awayFields.add(f.arr);
      if (f.dep === HOME && f.arr === HOME) x.homeFlights += 1;
      for (const pos2 of [depPos, arrPos]) if (pos2) x.countries.add(pos2.country);
      if (f.minutes > 0 && f.minutes < 30) x.short += 1;
      x.longest = Math.max(x.longest, f.minutes);
      if (f.takeoffHour !== null && f.takeoffHour < EARLY_HOUR) x.early += 1;
      if (nearSunset && (f.landings > 0 || club.landings === 'none')) x.sunset += 1;
      x.maxLandings = Math.max(x.maxLandings, f.landings);
      x.km += leg;
      if (leg && (!x.longestLeg || leg > x.longestLeg.km)) x.longestLeg = { km: leg, from: f.dep, to: f.arr };
      if (arrPos && f.arr !== HOME) {
        for (const [dir, val, better] of [['north', arrPos.lat, (a, b) => a > b], ['south', arrPos.lat, (a, b) => a < b],
          ['east', arrPos.lon, (a, b) => a > b], ['west', arrPos.lon, (a, b) => a < b]]) {
          if (!x.extremes[dir] || better(val, x.extremes[dir].val)) x.extremes[dir] = { val, field: f.arr };
        }
      }
    }
    if (f.instructor) get(f.instructor).instructorMinutes += f.minutes;
    if (f.pilot && f.intro) get(f.pilot).intro += 1;
    if (f.pilot && f.school) {
      const s = get(f.pilot).student;
      s.minutes += f.minutes;
      s.flights += 1;
      s.landings += f.landings;
      for (const a of [f.dep, f.arr]) if (a) s.fields.add(a);
      if (f.solo) s.soloMinutes += f.minutes;
    }
  }
  return m;
}

// Competition ranking: equal values share a place (1, 1, 3).
function ranker(members, value) {
  const list = members.map(x => [x.id, value(x)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const places = new Map();
  list.forEach(([id, v], i) => places.set(id, i > 0 && list[i - 1][1] === v ? places.get(list[i - 1][0]) : i + 1));
  return { of: list.length, place: id => places.get(id) ?? null };
}

const round1 = v => Math.round(v * 10) / 10;
const hours = min => round1(min / 60);

// Fields with a code are shown with it. The club's own fields without one are shown by name only.
function fieldLabel(code, lookup, club) {
  const p = lookup(code);
  if (!p) return code;
  const name = club.own[code] && !/^[A-Z]{4}$/.test(code) ? p.name : `${code} – ${p.name}`;
  return `${name} · ${countryName(p.country)}`;
}

// Awards. Each picks everyone sharing the best value; an award nobody qualifies for is left out.
function awards(members, lookup, previous, club) {
  const label = code => fieldLabel(code, lookup, club);
  const all = [...members.values()];
  const award = (id, title, how, unit, value, detail, lowest = false) => {
    const scored = all.map(x => [x, value(x)]).filter(([, v]) => v !== null && v !== undefined && v > 0);
    if (!scored.length) return null;
    const best = scored.reduce((b, [, v]) => (lowest ? Math.min(b, v) : Math.max(b, v)), lowest ? Infinity : -Infinity);
    const winners = scored.filter(([, v]) => v === best).map(([x]) => x);
    return {
      id, title, how, unit, value: (unit ?? '').startsWith('h') ? hours(best) : Math.round(best * 10) / 10,
      winners: winners.map(x => x.name), detail: detail ? detail(winners[0]) : null,
    };
  };
  const extreme = (dir, title) => {
    const sign = dir === 'south' || dir === 'west' ? -1 : 1;
    const a = award(dir, title, 'Längst bort i det här väderstrecket, räknat på landningar.', null,
      x => (x.extremes[dir] ? sign * x.extremes[dir].val + 1000 : null),
      x => `Flygfält: ${label(x.extremes[dir].field)}`);
    if (a) a.value = null;
    return a;
  };
  const studentsOnly = f => x => (x.student.flights ? f(x) : null);
  const favourite = x => Object.entries(x.aircraft).sort((a, b) => b[1] - a[1])[0];
  return [
    { id: 'hours', title: 'Timmarna i loggboken', intro: `Flygtiden räknas ${FLIGHT_TIMES[club.flightTime]}, som pilot. Lärartimmar finns under Skolan.`, awards: [
      award('most-hours', 'Årets timslukare', 'Flest timmar i luften.', 'h', x => x.minutes),
      award('most-flights', 'Flest flygpass', 'Flest loggade flygpass.', 'pass', x => x.flights),
      award('most-landings', 'Flest landningar', 'Flest registrerade landningar.', 'landningar', x => x.landings),
      award('most-months', 'Året runt', 'Flög under flest olika månader.', 'mån', x => x.months.filter(Boolean).length),
      award('winter', 'Vinterpiloten', 'Flest timmar i januari, februari och december.', 'h', x => WINTER.reduce((s, i) => s + x.months[i], 0)),
      award('summer', 'Sommarpiloten', 'Flest timmar i juni, juli och augusti.', 'h', x => SUMMER.reduce((s, i) => s + x.months[i], 0)),
      award('short', 'Snabbvarvet', 'Flest flygpass kortare än 30 minuter.', 'pass', x => x.short),
      award('longest', 'Uthålligheten', 'Längsta enskilda flygpasset.', 'h', x => x.longest),
      previous ? award('comeback', 'Comebackpiloten', 'Störst ökning av flygtiden sedan i fjol, utan skolflyg.', 'h mer',
        x => x.ownMinutes - (previous.get(x.id)?.ownMinutes ?? 0)) : null,
    ] },
    { id: 'destinations', title: club.texts.destinations, intro: 'Bortafält räknas från landningar. Sträckor räknas fågelvägen mellan fälten.', awards: [
      award('away-fields', 'Upptäckaren', 'Flest olika bortafält.', 'flygfält', x => x.awayFields.size),
      extreme('north', 'Nordligast'),
      extreme('south', 'Sydligast'),
      extreme('west', 'Västligast'),
      extreme('east', 'Östligast'),
      award('longest-leg', 'Längsta etappen', 'Längsta enskilda sträckan från ett fält till ett annat.', 'km', x => (x.longestLeg ? Math.round(x.longestLeg.km) : null),
        x => `${label(x.longestLeg.from)} → ${label(x.longestLeg.to)}`),
      award('distance', 'Globetrottern', 'Längsta sammanlagda sträckan mellan olika fält.', 'km', x => Math.round(x.km)),
      award('home', club.texts.homeAward, club.texts.homeAwardHow, 'pass', x => x.homeFlights),
    ] },
    { id: 'habits', title: 'Livet i cockpit', intro: club.landings === 'none' ? 'Flygplan och tider på dygnet.' : 'Flygplan, tider på dygnet och flitiga landningar.', awards: [
      award('one-aircraft', 'Trogen följeslagare', 'Flest timmar i ett och samma flygplan.', 'h', x => favourite(x)?.[1] ?? null, x => `Flygplan: ${favourite(x)[0]}`),
      award('early', 'Morgonpiggen', 'Flest starter före klockan 08.00.', 'starter', x => x.early),
      award('sunset', 'Solnedgångsflygaren', `Flest flygpass som landade inom ${SUNSET_WINDOW_MIN} minuter från solnedgången.`, 'pass', x => x.sunset),
      award('max-landings', 'Varvräknaren', 'Flest landningar under ett och samma flygpass.', 'landningar', x => x.maxLandings),
    ] },
    { id: 'school', title: 'Skolan', intro: 'Lärare, introflygningar och nästa generation i cockpit.', awards: [
      award('instructor', 'Flitigaste läraren', 'Flest timmar som flyglärare.', 'h', x => x.instructorMinutes),
      award('intro', 'Ambassadören', 'Flest introduktionsflygningar som pilot.', 'pass', x => x.intro),
      award('student-hours', 'Skolflygets hjälte', 'Flest timmar som elev.', 'h', studentsOnly(x => x.student.minutes)),
      award('student-flights', 'Startklar', 'Flest skolflygpass som elev.', 'pass', studentsOnly(x => x.student.flights)),
      award('student-landings', 'Landningsspecialisten', 'Flest landningar som elev.', 'landningar', studentsOnly(x => x.student.landings)),
      award('student-solo', 'Solostjärnan', 'Flest timmar ensam i flygplanet under utbildningen.', 'h', studentsOnly(x => x.student.soloMinutes)),
    ] },
  ].map(ch => ({ ...ch, awards: ch.awards.filter(Boolean) })).filter(ch => ch.awards.length);
}

const profiles = texts => ({
  instructor: ['Läromästaren', 'Du har suttit bredvid och sett andra växa. Det syns i loggboken.', x => [hours(x.instructorMinutes), 'timmar som lärare']],
  student: ['Eleven på väg', 'Varje varv är en lektion, och du har tagit många.', x => [hours(x.student.minutes), 'timmar som elev']],
  explorer: ['Upptäckaren', 'Hemma är bra, men det finns så många fält att landa på.', x => [x.awayFields.size, 'bortafält']],
  sunset: ['Solnedgångsflygaren', 'Du landar när himlen är som vackrast.', x => [x.sunset, 'landningar vid solnedgång']],
  morning: ['Morgonpiggen', 'Du var i luften innan kaffet hann kallna.', x => [x.early, 'starter före 08.00']],
  lander: ['Varvräknaren', 'Upp, runt, ner. Och en gång till.', x => [round1(x.landings / (x.minutes / 60)), 'landningar per timme']],
  cruiser: ['Långfärdaren', 'När du väl kommit upp finns det ingen anledning att skynda ner.', x => [Math.round(x.minutes / x.flights), 'minuter per pass i snitt']],
  local: [texts.homeProfile, texts.homeProfileText, x => [x.homeFlights, texts.homeProfileLabel]],
  neutral: ['Klubbpiloten', 'Lite av allt och precis lagom. Så ska ett flygår vara.', x => [x.flights, 'flygpass']],
});

function profileKey(x) {
  if (x.instructorMinutes > x.minutes) return 'instructor';
  if (x.student.minutes > x.minutes / 2) return 'student';
  if (x.awayFields.size >= 3) return 'explorer';
  if (x.sunset >= 3) return 'sunset';
  if (x.early >= 3) return 'morning';
  if (x.minutes > 0 && x.landings / (x.minutes / 60) >= 6) return 'lander';
  if (x.flights >= 3 && x.minutes / x.flights >= 50) return 'cruiser';
  if (x.flights >= 5 && x.homeFlights === x.flights) return 'local';
  return 'neutral';
}

// The whole year: the club's figures, the awards, and a function that gives one member's figures.
export function calculate({ flights: rawFlights, transactions, asOf, lookup, club: settings, previous = [] }) {
  const read = list => list.filter(counts(settings)).map(f => toFlight(f, settings));
  const flights = read(rawFlights);
  const members = perMember(flights, lookup, settings);
  const before = read(previous);
  const prevMembers = before.length ? perMember(before, lookup, settings) : null;
  const PROFILES = profiles(settings.texts);
  const withLandings = settings.landings !== 'none'; // Otherwise null, and the page leaves landings out.
  const all = [...members.values()];
  const year = Number(asOf.slice(0, 4));

  // Costs: the net of the transactions that are linked to a flight.
  const flightMinutes = new Map(flights.map(f => [f.id, f.minutes]));
  const cost = new Map();
  let clubCost = 0;
  const clubCharged = new Set();
  for (const t of transactions) {
    if (!t.flightlog_id || !t.user) continue;
    const c = cost.get(t.user.id) ?? { amount: 0, flights: new Set() };
    c.amount -= t.amount;
    c.flights.add(t.flightlog_id);
    cost.set(t.user.id, c);
    clubCost -= t.amount;
    clubCharged.add(t.flightlog_id);
  }
  const chargedMinutes = ids => [...ids].reduce((s, id) => s + (flightMinutes.get(id) ?? 0), 0);
  const clubMinutesCharged = chargedMinutes(clubCharged);

  const fields = new Set(flights.flatMap(f => [f.dep, f.arr]).filter(Boolean));
  const withoutPosition = [...fields].filter(c => !lookup(c)).sort();
  const countries = new Set([...fields].map(c => lookup(c)?.country).filter(Boolean));

  const club = {
    year, asOf,
    hours: hours(flights.reduce((s, f) => s + f.minutes, 0)),
    flights: flights.length,
    landings: withLandings ? flights.reduce((s, f) => s + f.landings, 0) : null,
    pilots: all.filter(x => x.flights).length,
    fields: fields.size,
    countries: countries.size,
    cost: transactions.length ? Math.round(clubCost) : null,
    costPerHour: clubMinutesCharged ? Math.round(clubCost / (clubMinutesCharged / 60)) : null,
    withoutPosition,
    chapters: awards(members, lookup, prevMembers, settings),
  };

  // Places among pilots, and among students for the student figures.
  const pilots = all.filter(x => x.flights);
  const students = all.filter(x => x.student.flights);
  const R = {
    minutes: ranker(pilots, x => x.minutes),
    flights: ranker(pilots, x => x.flights),
    landings: ranker(pilots, x => x.landings),
    favourite: ranker(pilots, x => Math.max(0, ...Object.values(x.aircraft))),
    away: ranker(pilots, x => x.awayFields.size),
    early: ranker(pilots, x => x.early),
    sunset: ranker(pilots, x => x.sunset),
    km: ranker(pilots, x => x.km),
    sMinutes: ranker(students, x => x.student.minutes),
    sFlights: ranker(students, x => x.student.flights),
    sLandings: ranker(students, x => x.student.landings),
    sFields: ranker(students, x => x.student.fields.size),
    sSolo: ranker(students, x => x.student.soloMinutes),
  };

  function personal(userId, name) {
    const x = members.get(userId);
    const monthsSoFar = Number(asOf.slice(5, 7));
    if (!x || !x.flights) return { name: firstName(x?.name ?? name), flew: false, instructorHours: x?.instructorMinutes ? hours(x.instructorMinutes) : 0 };
    const place = (r, label = 'piloter') => ({ place: r.place(x.id), of: r.of, group: label });
    const c = cost.get(x.id);
    const cm = c ? chargedMinutes(c.flights) : 0;
    const aircraft = Object.entries(x.aircraft).sort((a, b) => b[1] - a[1]).map(([reg, min]) => ({ reg, hours: hours(min) }));
    const bestMonth = x.months.indexOf(Math.max(...x.months));
    const s = x.student;
    const student = s.flights ? [
      { title: 'Timmar som elev', value: hours(s.minutes), unit: 'h', ...place(R.sMinutes, 'elever') },
      { title: 'Skolflygpass', value: s.flights, unit: 'pass', ...place(R.sFlights, 'elever') },
      ...(withLandings ? [{ title: 'Landningar som elev', value: s.landings, unit: 'landningar', ...place(R.sLandings, 'elever') }] : []),
      { title: 'Flygfält under utbildningen', value: s.fields.size, unit: 'fält', ...place(R.sFields, 'elever') },
      ...(s.soloMinutes ? [{ title: 'Ensamflygning', value: hours(s.soloMinutes), unit: 'h', ...place(R.sSolo, 'elever') }] : []),
    ] : null;
    const key = profileKey(x);
    const [title, text, fact] = PROFILES[key];
    const [factValue, factLabel] = fact(x);

    const placings = [
      ['Flygtid', R.minutes], ['Flygpass', R.flights], ['Landningar', R.landings], ['Flest timmar i ett flygplan', R.favourite],
      ['Flest bortafält', R.away], ['Flest morgonstarter', R.early], ['Flest landningar vid solnedgång', R.sunset],
      ['Längst sammanlagd sträcka', R.km],
      ...(s.flights ? [['Timmar som elev', R.sMinutes, 'elever'], ['Landningar som elev', R.sLandings, 'elever'], ['Ensamflygning', R.sSolo, 'elever']] : []),
    ].map(([t, r, g = 'piloter']) => ({ title: t, place: r.place(x.id), of: r.of, group: g }))
      .filter(p => p.place)
      .sort((a, b) => a.place - b.place || a.place / a.of - b.place / b.of)
      .slice(0, 3);

    let compare = null;
    const p = prevMembers?.get(x.id);
    if (prevMembers) {
      compare = {
        year: year - 1,
        hours: [hours(p?.minutes ?? 0), hours(x.minutes)],
        flights: [p?.flights ?? 0, x.flights],
        landings: withLandings ? [p?.landings ?? 0, x.landings] : null,
      };
    }

    return {
      name: firstName(x.name ?? name),
      flew: true,
      time: { hours: Math.floor(x.minutes / 60), minutes: x.minutes % 60, days: round1(x.minutes / 1440), ...place(R.minutes) },
      cost: c && c.amount > 0 ? {
        amount: Math.round(c.amount),
        perHour: cm ? Math.round(c.amount / (cm / 60)) : null,
        perFlight: Math.round(c.amount / c.flights.size),
        perMonth: Math.round(c.amount / monthsSoFar),
        clubPerHour: club.costPerHour,
      } : null,
      flights: { count: x.flights, ...place(R.flights), landings: withLandings ? x.landings : null, landingsPlace: place(R.landings) },
      aircraft: { favourite: aircraft[0], list: aircraft, ...place(R.favourite) },
      season: { months: x.months.map(hours), best: bestMonth, bestHours: hours(x.months[bestMonth]), monthsFlown: x.months.filter(Boolean).length },
      student,
      profile: { key, title, text, value: factValue, label: factLabel },
      trophies: placings,
      compare,
    };
  }

  return { club, personal };
}

const firstName = name => String(name ?? '').trim().split(/\s+/)[0] || 'pilot';
