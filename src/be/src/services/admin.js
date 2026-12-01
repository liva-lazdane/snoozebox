// Operator settings: stays list, tariffs, long-stay steps, discount codes, students (FR-20 to FR-22, FR-27, FR-28).
import { withTransaction } from '../db.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import * as validate from '../lib/validate.js';
import * as sessions from '../repositories/sessions.js';
import * as pricingRepo from '../repositories/pricing.js';
import * as discounts from '../repositories/discounts.js';
import * as users from '../repositories/users.js';
import { present } from './sessions.js';
import { getPricing } from './pricing.js';

// ---------------------------------------------------------------- Stays (FR-22)
const STATUSES = ['open', 'unpaid', 'paid', 'free'];

export async function listSessions(query) {
  const locationId = query.locationId ? validate.id(query.locationId, 'invalid_input') : null;
  const status = query.status || null;
  if (status && !STATUSES.includes(status)) throw badRequest('invalid_input');
  const [rows, pricing] = await Promise.all([sessions.listAll({ locationId, status }), getPricing()]);
  return rows.map((s) => present(s, pricing));
}

// ---------------------------------------------------------------- Tariffs (FR-20)
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

function covers(t, minute) {
  const from = toMin(t.startsAt);
  const to = toMin(t.endsAt);
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}

export const getTariffs = () => pricingRepo.listTariffs();

/** Every quarter hour of the day must have EXACTLY one active tariff – otherwise no price can be calculated */
export async function saveTariffs(body) {
  if (!Array.isArray(body) || body.length > 20) throw badRequest('invalid_input');
  const list = body.map((t) => ({
    name: String(t?.name ?? '').trim().slice(0, 40),
    pricePerUnitH: Number(t?.pricePerUnitH),
    startsAt: String(t?.startsAt ?? ''),
    endsAt: String(t?.endsAt ?? ''),
    active: t?.active !== false,
  }));
  for (const t of list) {
    if (!t.name) throw badRequest('tariff_name_required');
    if (!TIME_RE.test(t.startsAt) || !TIME_RE.test(t.endsAt) || t.startsAt === t.endsAt) throw badRequest('tariff_time_invalid');
    if (!Number.isInteger(t.pricePerUnitH) || t.pricePerUnitH <= 0 || t.pricePerUnitH > 1_000_000) throw badRequest('tariff_price_invalid');
  }
  const active = list.filter((t) => t.active);
  for (let m = 0; m < 1440; m += 15) {
    const n = active.filter((t) => covers(t, m)).length;
    if (n === 0) throw badRequest('tariffs_gap');
    if (n > 1) throw badRequest('tariffs_overlap');
  }
  await withTransaction((db) => pricingRepo.replaceTariffs(list, db));
  return pricingRepo.listTariffs();
}

// ---------------------------------------------------------------- Long-stay steps + max stay (FR-27)
export async function getSettings() {
  const p = await getPricing();
  return { unitMinutes: p.unitMinutes, maxStayMinutes: p.maxStayMinutes, longStaySteps: p.longStaySteps };
}

export async function saveSettings(body) {
  if (!Array.isArray(body?.longStaySteps) || body.longStaySteps.length > 10) throw badRequest('invalid_input');
  const steps = body.longStaySteps
    .map((s) => ({ fromMinute: Number(s?.fromMinute), percentOff: Number(s?.percentOff) }))
    .sort((a, b) => a.fromMinute - b.fromMinute);
  if (!steps.length || steps[0].fromMinute !== 0) throw badRequest('steps_must_start_at_zero');
  if (steps.some((s) => !Number.isInteger(s.fromMinute) || s.fromMinute < 0)) throw badRequest('invalid_input');
  if (steps.some((s) => !Number.isInteger(s.percentOff) || s.percentOff < 0 || s.percentOff > 90)) throw badRequest('steps_percent_invalid');
  if (new Set(steps.map((s) => s.fromMinute)).size !== steps.length) throw badRequest('steps_duplicate');
  const maxStay = Number(body.maxStayMinutes);
  if (!Number.isInteger(maxStay) || maxStay < 60 || maxStay > 1440) throw badRequest('max_stay_invalid');

  await withTransaction(async (db) => {
    await pricingRepo.replaceLongStaySteps(steps, db);
    await pricingRepo.setSetting('max_stay_minutes', maxStay, db);
  });
  return getSettings();
}

// ---------------------------------------------------------------- Discount codes (FR-21)
const discountView = (d) => ({
  code: d.code, type: d.type, value: d.value, audience: d.audience,
  assignedEmails: d.assigned_emails, oncePerNapPass: d.once_per_nap_pass,
  active: d.active, validUntil: d.valid_until_text,
});

export async function listDiscounts() {
  return (await discounts.listAll()).map(discountView);
}

async function cleanDiscount(input) {
  const d = {
    code: String(input?.code ?? '').trim().toUpperCase(),
    type: input?.type,
    value: Number(input?.value),
    audience: input?.audience,
    oncePerNapPass: Boolean(input?.oncePerNapPass),
    active: input?.active !== false,
    validUntil: input?.validUntil || null,
  };
  if (!/^[A-Z0-9]{3,20}$/.test(d.code)) throw badRequest('discount_code_invalid');
  if (!['percent', 'fixed'].includes(d.type)) throw badRequest('discount_type_invalid');
  if (!Number.isInteger(d.value) || d.value <= 0 || (d.type === 'percent' && d.value > 100) || d.value > 10_000_000) {
    throw badRequest('discount_value_invalid');
  }
  if (!['public', 'students', 'assigned'].includes(d.audience)) throw badRequest('discount_audience_invalid');
  if (d.validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(d.validUntil)) throw badRequest('invalid_input');
  let userIds = [];
  if (d.audience === 'assigned') {
    const emails = [...new Set((Array.isArray(input?.assignedEmails) ? input.assignedEmails : [])
      .map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
    const found = emails.length ? await users.findByEmails(emails) : [];
    if (!emails.length || found.length !== emails.length) throw badRequest('discount_emails_invalid');
    userIds = found.map((u) => u.id);
  }
  return { d, userIds };
}

export async function createDiscount(input) {
  const { d, userIds } = await cleanDiscount(input);
  if (await discounts.findByCode(d.code)) throw conflict('discount_code_taken');
  await withTransaction(async (db) => {
    const id = await discounts.insert(d, db);
    await discounts.setAssignments(id, userIds, db);
  });
  return discountView(await discounts.findByCode(d.code));
}

export async function updateDiscount(originalCode, input) {
  const existing = await discounts.findByCode(String(originalCode).toUpperCase());
  if (!existing) throw notFound('discount_not_found');
  const { d, userIds } = await cleanDiscount(input);
  await withTransaction(async (db) => {
    await discounts.update(existing.id, d, db);      // a taken new code → database refuses → discount_code_taken
    await discounts.setAssignments(existing.id, userIds, db);
  });
  return discountView(await discounts.findByCode(d.code));
}

/** Stays that used the code keep their price and the copied code text (sessions.discount_code) */
export async function deleteDiscount(code) {
  const existing = await discounts.findByCode(String(code).toUpperCase());
  if (!existing || !(await discounts.remove(existing.id))) throw notFound('discount_not_found');
}

// ---------------------------------------------------------------- Students (FR-28, BR-17)
export async function listStudents() {
  return (await users.listStudents()).map((u) => ({ id: u.id, name: u.name, email: u.email, isic: u.isic_number }));
}

export async function removeStudent(rawId) {
  const user = await users.findById(validate.id(rawId, 'user_not_found'));
  if (!user) throw notFound('user_not_found');
  await users.setIsic(user.id, null);
}
