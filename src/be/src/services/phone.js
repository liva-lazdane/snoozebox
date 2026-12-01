// SMS codes for phone verification (FR-01, FR-05, BR-16).
import { config } from '../config.js';
import { sixDigits, sha256 } from '../lib/random.js';
import { sendSms } from '../lib/notifier.js';
import { badRequest, tooMany } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as verifications from '../repositories/verifications.js';

const CODE_MINUTES = 10;           // a code is valid for 10 minutes
const MAX_CODES_PER_PHONE = 3;     // max. 3 SMS per phone number …
const PER_MINUTES = 10;            // … in 10 minutes
const MAX_ATTEMPTS = 5;            // max. 5 wrong tries per code

export async function requestCode(rawPhone) {
  const phone = validate.phone(rawPhone);
  if (await verifications.countRecentPhoneCodes(phone, PER_MINUTES) >= MAX_CODES_PER_PHONE) {
    throw tooMany();
  }
  const code = sixDigits();
  await verifications.createPhoneCode({ phone, codeHash: sha256(`${phone}:${code}`), minutesValid: CODE_MINUTES });
  sendSms(phone, `SnoozeBox: your code is ${code}`);
  return { sent: true, ...(config.devShowCodes && { demoCode: code }) };
}

/** Throws if the code is wrong; marks the code as used if it is right. */
export async function checkCode(rawPhone, rawCode) {
  const phone = validate.phone(rawPhone);
  const code = validate.smsCode(rawCode);
  const entry = await verifications.latestValidPhoneCode(phone);
  if (!entry) throw badRequest('code_expired');
  if (entry.attempts >= MAX_ATTEMPTS) throw tooMany();
  if (entry.code_hash !== sha256(`${phone}:${code}`)) {
    await verifications.addPhoneCodeAttempt(entry.id);
    throw badRequest('code_invalid');
  }
  await verifications.markPhoneCodeUsed(entry.id);
  return phone;
}
