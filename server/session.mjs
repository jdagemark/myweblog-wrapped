// A signed cookie that says who is logged in and until when. Nothing about the password is in it.
import crypto from 'node:crypto';

export const COOKIE = process.env.COOKIE_NAME ?? 'wrapped_session';
export const MAX_AGE_DAYS = 30;

export function sessions(secret) {
  const sign = data => crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return {
    create(user, now = Date.now()) {
      const data = Buffer.from(JSON.stringify({ id: user.id, name: user.name, exp: now + MAX_AGE_DAYS * 86400000 })).toString('base64url');
      return `${data}.${sign(data)}`;
    },
    read(value, now = Date.now()) {
      if (!value) return null;
      const [data, mac] = value.split('.');
      if (!data || !mac) return null;
      const expected = sign(data);
      if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
      try {
        const s = JSON.parse(Buffer.from(data, 'base64url').toString());
        return s.exp > now ? { id: s.id, name: s.name } : null;
      } catch { return null; }
    },
  };
}

export function cookieHeader(value, secure, maxAgeSeconds = MAX_AGE_DAYS * 86400) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

export function readCookie(header) {
  for (const part of String(header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}
