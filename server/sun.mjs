// When a clock in the given time zone shows this time ("2026-06-21T22:05…"), as ms since 1970.
export function clockToUtc(clock, timeZone) {
  const wall = Date.parse(`${clock.slice(0, 19).padEnd(19, ':00')}Z`);
  const shown = ms => Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' }).format(ms).replace(' ', 'T')}Z`);
  const guess = wall - (shown(wall) - wall);
  return guess - (shown(guess) - wall); // The second step is for the hours around a clock change.
}

// Sunset as a point in time (ms since 1970, UTC), from the NOAA approximation.
// Good to a minute or two, which is enough for "near sunset".
export function sunsetUtc(dateStr, lat, lon) {
  const rad = Math.PI / 180;
  const date = new Date(dateStr + 'T12:00:00Z');
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = Math.floor((date - start) / 86400000);
  const g = (2 * Math.PI / 365) * (day - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) -
    0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = (Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl))) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH < -1 || cosH > 1) return null; // midnight sun or polar night
  const ha = Math.acos(cosH) / rad;
  const minutes = 720 - 4 * (lon - ha) - eqTime;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) + minutes * 60000;
}
