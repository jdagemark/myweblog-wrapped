// Made-up members, flights and charges in the shape myWebLog returns them. No real people.
// Logins in demo mode: "pilot" (an ordinary pilot), "elev" (a student), "ny" (no flights this year). Any password.

const NAMES = ['Kalle Molnström', 'Stina Vingberg', 'Olle Propell', 'Maja Banström', 'Nils Hjulsten', 'Greta Höjdkvist',
  'Bertil Medvind', 'Lisa Landström', 'Erik Klaffman', 'Ines Rullbana', 'Arvid Stigvall', 'Tove Kurshall'];
// Spread over Sweden, and one in Denmark.
const AWAY = ['ESSV', 'ESOW', 'ESMQ', 'ESNU', 'ESTA', 'ESSD', 'EKRN', 'ESOE'];

export const DEMO_LOGINS = { pilot: 1, elev: 4, ny: 12 };

function random(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

// The home field and the flight types are the club's own, so that its settings can be tried out.
export function demoYear(year, club, seed = year) {
  const HOME = club.home.code;
  const SCHOOL = club.flightTypes.school[0] ?? 'SKOLNING';
  const TYPES = ['PRIVAT', 'PRIVAT', 'PRIVAT', SCHOOL, club.flightTypes.intro[0] ?? 'INTRODUKTION', 'TEKNISK'];
  const FIELDS = [HOME, HOME, HOME, HOME, ...AWAY];
  const rnd = random(seed);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const members = NAMES.map((name, i) => ({ id: i + 1, name }));
  const instructor = members[5];
  const students = [members[3], members[7]];
  const flights = [];
  const transactions = [];
  let id = seed * 1000;
  const flyers = members.slice(0, 11);
  for (let day = new Date(Date.UTC(year, 0, 3)); day.getUTCFullYear() === year && day <= new Date(Date.UTC(year, 11, 29)); day.setUTCDate(day.getUTCDate() + 1)) {
    const month = day.getUTCMonth();
    const busy = [0.05, 0.1, 0.2, 0.4, 0.6, 0.6, 0.7, 0.6, 0.4, 0.25, 0.15, 0.05][month];
    if (rnd() > busy) continue;
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      let type = pick(TYPES);
      let pilot = pick(flyers);
      if (type === SCHOOL || students.includes(pilot)) { type = SCHOOL; pilot = pick(students); }
      const school = type === SCHOOL;
      const solo = school && rnd() < 0.2;
      const away = !school && type !== 'TEKNISK' && rnd() < 0.3;
      const dep = away && rnd() < 0.3 ? pick(FIELDS) : HOME;
      const arr = away ? pick(FIELDS) : dep;
      const minutes = school ? 30 + Math.floor(rnd() * 40) : away ? 40 + Math.floor(rnd() * 110) : 10 + Math.floor(rnd() * 50);
      const landings = school ? 3 + Math.floor(rnd() * 10) : away ? 1 : 1 + Math.floor(rnd() * 4);
      const hour = 6 + Math.floor(rnd() * 14);
      const date = day.toISOString().slice(0, 10);
      const offset = month > 2 && month < 10 ? 2 : 1;
      const takeoff = new Date(Date.UTC(year, month, day.getUTCDate(), hour - offset, Math.floor(rnd() * 60)));
      const landing = new Date(takeoff.getTime() + minutes * 60000);
      const local = d => new Date(d.getTime() + offset * 3600000).toISOString().slice(0, 16) + ':00Z';
      id++;
      flights.push({
        id, date,
        object: { id: 1, registration: rnd() < 0.8 ? 'SE-DEMO' : 'SE-TEST' },
        flight_type: { id: 1, name: type },
        departure: { airport: { icao: dep }, takeoff_at: local(takeoff), takeoff_utc: takeoff.toISOString() },
        arrival: { airport: { icao: arr }, landing_at: local(landing), landing_utc: landing.toISOString() },
        pilot: { id: pilot.id, name: pilot.name },
        instructor: school && !solo ? { id: instructor.id, name: instructor.name } : null,
        is_solo_instruction: school ? solo : null,
        totals: { airborne_minutes: minutes, block_minutes: minutes + 10, tach_minutes: minutes, hobbs_minutes: minutes + 5 },
        number_of_flights: landings,
      });
      transactions.push({ id, date, amount: -Math.round(minutes * 15), flightlog_id: id, user: { id: pilot.id, name: pilot.name } });
    }
  }
  return { members, flights, transactions };
}
