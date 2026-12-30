// Reads from myWebLog's Main API v5 with the club's token. Only reads; never writes.
const BASE = 'https://api.myweblog.se/main/v5';

export function client({ token, clientId, fetchImpl = fetch }) {
  let access = null;
  let expires = 0;

  async function bearer() {
    if (access && Date.now() < expires - 60000) return access;
    const res = await fetchImpl(`${BASE}/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${clientId}:${token}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw new Error(`myWebLog token: ${res.status}`);
    const d = await res.json();
    access = d.access_token;
    expires = Date.now() + d.expires_in * 1000;
    return access;
  }

  async function request(path, init = {}, retries = 3) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(`${BASE}${path}`, {
        ...init, headers: { ...init.headers, Authorization: `Bearer ${await bearer()}`, Accept: 'application/json' },
      });
      if (res.status === 429 && attempt < retries) {
        await new Promise(r => setTimeout(r, Number(res.headers.get('retry-after') ?? 5) * 1000));
        continue;
      }
      return res;
    }
  }

  async function all(path, params) {
    const out = [];
    for (let offset = 0; ; offset += 500) {
      const q = new URLSearchParams({ ...params, limit: '500', offset: String(offset) });
      const res = await request(`${path}?${q}`);
      if (!res.ok) throw new Error(`myWebLog ${path}: ${res.status}`);
      const d = await res.json();
      out.push(...d.data);
      if (!d.meta?.has_more) return out;
    }
  }

  async function get(path) {
    const res = await request(path);
    if (!res.ok) throw new Error(`myWebLog ${path}: ${res.status}`);
    return (await res.json()).data;
  }

  return {
    organization: () => get('/organization'),
    flightTypes: () => all('/flight-types', {}),
    flights: (from, to) => all('/flightlogs', { date_from: from, date_to: to }),

    async activeMembers() {
      const res = await request(`/users?${new URLSearchParams({ active: 'true', limit: '1', include_total: 'true' })}`);
      if (!res.ok) throw new Error(`myWebLog /users: ${res.status}`);
      return (await res.json()).meta?.total ?? null;
    },
    transactions: (from, to) => all('/transactions', { date_from: from, date_to: to }),

    // Whether a username and password are the login of an active member. The password is not kept.
    async checkLogin(username, password) {
      const res = await request('/login-checks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
        signal: AbortSignal.timeout(15000),
      }, 0); // Never tried again: each try counts towards the limit for the club's token.
      if (res.status === 429) {
        const seconds = Number(res.headers.get('retry-after'));
        const problem = await res.json().catch(() => ({}));
        // 10012 is about this username only. Everything else is about the token.
        return { valid: false, busy: true, waitMs: (seconds > 0 ? seconds : 600) * 1000, userOnly: Number(problem.code) === 10012 };
      }
      if (!res.ok) throw new Error(`myWebLog login check: ${res.status}`);
      const d = (await res.json()).data;
      return d.valid ? { valid: true, user: { id: d.user.id, name: d.user.name } } : { valid: false };
    },
  };
}
