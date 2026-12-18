// Limits on the sign-in, sign-up and recovery requests, per client address, so nobody can guess
// invite or recovery codes, or hammer the passkey endpoints, at machine speed. In memory: a
// restart forgets the counts, which is fine for limits measured in minutes.

const isPrivate = ip => /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip) || ip === '::';

/**
 * The address of whoever is on the other end. The API sits behind nginx (web/nginx.conf, which
 * appends the address it saw to X-Forwarded-For) and, on a server with a domain, Caddy in front
 * of that. Proxies only ever append on the right, so the rightmost public address is the client
 * as our own proxies saw it; anything a client writes into the header lands to the left of it
 * and is ignored. With no public address in the chain (a home network), the address nginx saw
 * is used.
 */
export function clientIp(req) {
  const peer = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim().replace(/^::ffff:/, '')).filter(Boolean);
  chain.push(peer);
  for (let i = chain.length - 1; i >= 0; i--) if (chain[i] && !isPrivate(chain[i])) return chain[i];
  return chain.length > 1 ? chain[chain.length - 2] : peer;
}

/** A fixed-window counter: `max` requests per `windowMs` for each key. */
export function limiter({ max, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  return {
    /** Counts one request. Returns 0 when it may go ahead, otherwise the seconds to wait. */
    take(key) {
      const t = now();
      if (hits.size > 10000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
      let h = hits.get(key);
      if (!h || h.reset <= t) { h = { n: 0, reset: t + windowMs }; hits.set(key, h); }
      h.n++;
      return h.n > max ? Math.ceil((h.reset - t) / 1000) : 0;
    }
  };
}

const MIN = 60000;
// Signing in is two requests (options, verify); 30 in 10 minutes is 15 tries. Codes (invite,
// recovery) get 20 in 10 minutes: one person needs two, and a trainer signing up clients on the
// gym's Wi-Fi (one address for all of them) can still do ten in a row.
const login = limiter({ max: 30, windowMs: 10 * MIN });
const codes = limiter({ max: 20, windowMs: 10 * MIN });
export const LIMITED = {
  'POST /api/login/options': login, 'POST /api/login/verify': login,
  'POST /api/register/options': codes, 'POST /api/register/verify': codes,
  'POST /api/recover/options': codes, 'POST /api/recover/verify': codes
};
