// Rate limit (NFR-05): max. N requests per time window per IP address.
// Stops people from trying thousands of passwords or SMS codes. Kept in memory –
// fine for one server; with several servers it would live in a shared store (e.g. Redis).
import { tooMany } from '../lib/errors.js';

export function rateLimit({ max, windowMs = 15 * 60 * 1000, name = 'default' }) {
  const hits = new Map();   // ip → { count, resetAt }

  // clean up old entries once a minute
  setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) if (entry.resetAt < now) hits.delete(ip);
  }, 60_000).unref();

  return (req, res, next) => {
    const now = Date.now();
    const key = `${name}:${req.ip}`;
    let entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('RateLimit-Remaining', Math.max(0, max - entry.count));
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return next(tooMany());
    }
    next();
  };
}
