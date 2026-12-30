// Decides whether a login may be checked with myWebLog at all. myWebLog lets the club's
// token fail 20 checks in 10 minutes, whatever the usernames, and then refuses everyone.
// We stop before that. Only failed logins count, so members can share an address.
export const WINDOW_MS = 10 * 60000;
export const PER_ADDRESS = 8;
export const ALL_TOGETHER = 15;

export function loginLimits(now = () => Date.now()) {
  let failures = []; // { at, address }. A check in progress counts until it turns out well.
  const pausedUsers = new Map(); // username -> until
  let pausedUntil = 0;

  return {
    // Gives a check to finish, or null if myWebLog must not be asked now.
    start(address, username) {
      const t = now();
      const user = username.toLowerCase();
      failures = failures.filter(f => t - f.at < WINDOW_MS);
      for (const [u, until] of pausedUsers) if (until <= t) pausedUsers.delete(u);
      if (t < pausedUntil || pausedUsers.has(user)) return null;
      if (failures.length >= ALL_TOGETHER) return null;
      if (failures.filter(f => f.address === address).length >= PER_ADDRESS) return null;
      const entry = { at: t, address };
      failures.push(entry);
      return {
        // The login was right, or the check was never made. A failed one just stays counted.
        forget() { failures = failures.filter(f => f !== entry); },
        // myWebLog said wait: for this username only, or for the whole token.
        pause(ms, userOnly) {
          const until = now() + ms;
          if (userOnly) pausedUsers.set(user, until);
          else pausedUntil = Math.max(pausedUntil, until);
        },
      };
    },
  };
}
