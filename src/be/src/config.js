// All settings come from environment variables (set in docker/compose.yaml from docker/.env).
// Secrets are never written in the code.

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (see docker/.env.example)`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  terminalApiKey: required('TERMINAL_API_KEY'),
  // Demo only: send SMS codes and reset links back to the browser (there is no real SMS / e-mail)
  devShowCodes: process.env.DEV_SHOW_CODES === 'true',
  // true when the site runs on HTTPS (then the cookie is only sent over HTTPS)
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  // Max. requests per 15 minutes per IP for sign-in / sign-up / password / SMS (NFR-05)
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX ?? 20),
  // Max. NapPass look-ups per 15 minutes per IP (pay page) – stops guessing codes NP-AAAAAA, NP-AAAAAB …
  lookupRateLimitMax: Number(process.env.LOOKUP_RATE_LIMIT_MAX ?? 60),
  sessionDays: 7,
};
