// NapPass rules (FR-01, BR-16: one NapPass per phone, one per account).
import { pool } from '../db.js';
import { randomCode } from '../lib/random.js';
import * as napPasses from '../repositories/nap-passes.js';
import * as phoneService from './phone.js';

/** Create a NapPass with a new random code (tries again in the rare case the code exists). */
export async function createNapPass({ phone, userId = null }, db = pool) {
  for (let i = 0; i < 5; i++) {
    const created = await napPasses.insert({ code: `NP-${randomCode(6)}`, phone, userId }, db);
    if (created) return created;
  }
  throw new Error('Could not create a unique NapPass code');
}

/** Guest flow on the home page: SMS code is right → NapPass of this phone (existing or new). */
export async function verifyPhoneAndGetNapPass(rawPhone, rawCode) {
  const phone = await phoneService.checkCode(rawPhone, rawCode);
  const existing = await napPasses.findByPhone(phone);
  if (existing) return { napPass: { code: existing.code, phone }, existing: true };
  const created = await createNapPass({ phone });
  return { napPass: { code: created.code, phone }, existing: false };
}
