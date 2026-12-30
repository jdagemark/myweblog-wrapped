// Checks the club's settings against its flight log. Only reads, saves nothing, prints no names.
// Run it with scripts/check-club.sh. See docs/club-settings.md.
import fs from 'node:fs';
import { client } from './myweblog.mjs';
import { airports, makeLookup, fieldsIn } from './airfields.mjs';
import { CLUB_FILE, parseClub, loadClub, todayIn, defaultYear } from './club.mjs';
import { inspect, suggest } from './inspect.mjs';

const TOKEN_FILE = process.env.TOKEN_FILE ?? '/run/secrets/myweblog-token';

async function main() {
  const own = fs.existsSync(CLUB_FILE);
  let club = own ? loadClub() : null; // Mistakes in the file are shown before anything is fetched.
  const [token, clientId] = fs.readFileSync(TOKEN_FILE, 'utf8').split('\n').map(s => s.trim());
  const api = client({ token, clientId });
  const today = todayIn(club?.timeZone ?? 'Europe/Stockholm');
  const year = Number(process.env.YEAR || defaultYear(today));
  const [organization, flightTypes, flights] = await Promise.all([
    api.organization(), api.flightTypes(), api.flights(`${year}-01-01`, today < `${year}-12-31` ? today : `${year}-12-31`),
  ]);
  if (!own) {
    const start = suggest(organization, flights);
    console.log(`There is no ${CLUB_FILE} yet. Start with this, and check every line:\n\n${JSON.stringify(start, null, 2)}\n`);
    club = parseClub(start);
  }
  const warnings = [];
  const lookup = makeLookup(await airports(fieldsIn(flights, club), null, (...a) => warnings.push(a.join(' '))), club);
  const { lines, problems } = inspect({ flights, flightTypes, club, lookup });
  problems.unshift(...warnings);
  console.log([`${organization.name ?? club.club}, ${year}`, '', ...lines, ''].join('\n'));
  console.log(problems.length ? `To look at:\n${problems.map(p => `  - ${p}`).join('\n')}` : 'Nothing to change.');
}

main().catch(e => { console.error(e.message); process.exitCode = 1; });
