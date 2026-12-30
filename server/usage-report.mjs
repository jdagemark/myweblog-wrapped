// Prints who has used the Wrapped, and when. Run inside the app's container:
//   docker compose exec app node server/usage-report.mjs
import fs from 'node:fs';
import path from 'node:path';
import { readUsage, summarise, report } from './usage.mjs';
import { client } from './myweblog.mjs';
import { loadClub } from './club.mjs';

const DATA_DIR = process.env.DATA_DIR ?? '/data';
const TOKEN_FILE = process.env.TOKEN_FILE ?? '/run/secrets/myweblog-token';
const file = path.join(DATA_DIR, 'usage.jsonl');
const club = loadClub();
if (!club.recordUsage) console.log('Usage is not recorded now: recordUsage is off in the club settings.\n');
const entries = fs.existsSync(file) ? readUsage(fs.readFileSync(file, 'utf8')) : [];

// The number of active members, for the share. Left out if myWebLog cannot be reached.
let active = null;
try {
  const [token, clientId] = fs.readFileSync(TOKEN_FILE, 'utf8').split('\n').map(s => s.trim());
  active = await client({ token, clientId }).activeMembers();
} catch (e) {
  console.error(`(The number of active members could not be fetched: ${e.message})`);
}
console.log(report(summarise(entries, active, club.timeZone)));
