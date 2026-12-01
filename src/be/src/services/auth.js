// Accounts: sign in, sign up, password reset (FR-05 to FR-07).
import { config } from '../config.js';
import { withTransaction } from '../db.js';
import { hashPassword, verifyPassword, DUMMY_HASH } from '../lib/password.js';
import { urlToken, sha256 } from '../lib/random.js';
import { sendEmail } from '../lib/notifier.js';
import { badRequest, conflict, unauthorized } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as users from '../repositories/users.js';
import * as napPasses from '../repositories/nap-passes.js';
import * as verifications from '../repositories/verifications.js';
import * as phoneService from './phone.js';
import { createNapPass } from './nap-passes.js';

const RESET_MINUTES = 60;

/** What the API shows about a user – never the password hash */
export const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role, isStudent: Boolean(u.isic_number),
});

export async function signIn(rawEmail, rawPassword) {
  const email = String(rawEmail ?? '').trim().toLowerCase();
  const password = String(rawPassword ?? '');
  const user = email ? await users.findByEmail(email) : null;
  // Always run the slow hash check, so "unknown e-mail" and "wrong password" take the same time
  // and give the SAME error – attackers cannot find out which e-mails have an account.
  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('invalid_credentials');
  return user;
}

export async function signUp(body) {
  const name = validate.name(body.name);
  const email = validate.email(body.email);
  const password = validate.password(body.password);
  const phone = validate.phone(body.phone);

  if (await users.findByEmail(email)) throw conflict('email_taken');
  const existingNapPass = await napPasses.findByPhone(phone);
  if (existingNapPass?.user_id) throw conflict('phone_taken');        // BR-16: one account per phone
  await phoneService.checkCode(phone, body.code);

  const passwordHash = await hashPassword(password);
  // Account + NapPass together: both are saved, or neither
  const user = await withTransaction(async (db) => {
    const created = await users.create({ name, email, passwordHash }, db);
    if (existingNapPass) {
      await napPasses.assignUser(existingNapPass.id, created.id, db);   // FR-05: guest NapPass moves in
    } else {
      await createNapPass({ phone, userId: created.id }, db);
    }
    return created;
  });
  return { user, napPassMoved: Boolean(existingNapPass) };
}

export async function requestPasswordReset(rawEmail) {
  const email = String(rawEmail ?? '').trim().toLowerCase();
  const user = email ? await users.findByEmail(email) : null;
  let link = null;
  if (user) {
    const token = urlToken();
    await verifications.createReset({ userId: user.id, tokenHash: sha256(token), minutesValid: RESET_MINUTES });
    link = `reset_password.html?token=${token}`;
    sendEmail(user.email, 'SnoozeBox – new password', `Open this link within 1 hour: /${link}`);
  }
  // The same answer whether the account exists or not (privacy)
  return { sent: true, ...(config.devShowCodes && { demoLink: link }) };
}

export async function resetPassword(rawToken, rawPassword) {
  const password = validate.password(rawPassword);
  const passwordHash = await hashPassword(password);
  const userId = await verifications.useReset(sha256(String(rawToken ?? '')));   // valid once, 1 hour
  if (!userId) throw badRequest('token_invalid');
  await users.updatePassword(userId, passwordHash);
}
