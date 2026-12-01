// "My account" for signed-in nappers (FR-10 to FR-14).
import * as validate from '../lib/validate.js';
import * as napPasses from '../repositories/nap-passes.js';
import * as sessions from '../repositories/sessions.js';
import * as discounts from '../repositories/discounts.js';
import * as users from '../repositories/users.js';
import { publicUser } from './auth.js';
import { present } from './sessions.js';
import { getPricing } from './pricing.js';

export async function getMyAccount(user) {
  const napPass = await napPasses.findByUserId(user.id);
  const [list, pricing, available] = await Promise.all([
    napPass ? sessions.listByNapPass(napPass.id) : [],
    getPricing(),
    discounts.listForUser(user.id, Boolean(user.isic_number)),
  ]);
  const myDiscounts = [];
  for (const d of available) {
    const used = Boolean(napPass) && d.once_per_nap_pass && (await discounts.usedByNapPass(d.id, napPass.id));
    myDiscounts.push({ code: d.code, type: d.type, value: d.value, audience: d.audience, used });
  }
  return {
    user: { ...publicUser(user), isic: user.isic_number },
    napPass: napPass && {
      code: napPass.code,
      phone: napPass.phone,
      blocked: list.some((s) => s.payment_status === 'unpaid'),
    },
    discounts: myDiscounts,
    sessions: list.map((s) => present(s, pricing)),
  };
}

/** BR-17: ISIC format is checked; the database makes sure one ISIC = one account */
export async function setIsic(user, raw) {
  const isic = validate.isic(raw);
  await users.setIsic(user.id, isic);
  return { isic, isStudent: true };
}

export async function removeIsic(user) {
  await users.setIsic(user.id, null);
  return { isStudent: false };
}
