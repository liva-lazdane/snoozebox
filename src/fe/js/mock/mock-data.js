// Fake data for Step 4c (same structure the real backend will send later).
// Same values as the demo data in docs/04a_data_model.md.

export const locations = [
  { id: 1, name: 'Letiště Václava Havla – Terminál 1', city: 'Praha',
    pods: ['free', 'occupied', 'cleaning', 'free', 'out_of_order', 'free'] },
  { id: 2, name: 'Letiště Václava Havla – Terminál 2', city: 'Praha',
    pods: ['occupied', 'occupied', 'free', 'cleaning'] },
  { id: 3, name: 'Praha hlavní nádraží', city: 'Praha',
    pods: ['occupied', 'occupied', 'occupied', 'cleaning', 'occupied', 'out_of_order'] },
  { id: 4, name: 'Brno hlavní nádraží', city: 'Brno',
    pods: ['free', 'free', 'occupied', 'free'] },
  { id: 5, name: 'Univerzitní kampus', city: 'Pardubice',
    pods: ['free', 'occupied', 'free', 'cleaning'] },
];

/** Tariffs, long-stay steps and limits (BR-06 to BR-08, BR-14) */
export const pricing = {
  unitMinutes: 15,
  maxStayMinutes: 720,
  tariffs: [
    { id: 1, name: 'day',   pricePerUnitH: 5000, startsAt: '06:00', endsAt: '22:00' },
    { id: 2, name: 'night', pricePerUnitH: 3000, startsAt: '22:00', endsAt: '06:00' },
  ],
  longStaySteps: [
    { fromMinute: 0,   percentOff: 0 },
    { fromMinute: 120, percentOff: 30 },
    { fromMinute: 360, percentOff: 50 },
  ],
};

/** Discount codes (BR-09, BR-10) */
export const discounts = [
  { code: 'STUDENT20', type: 'percent', value: 20, audience: 'students', oncePerNapPass: false, active: true, validUntil: null },
  { code: 'FIRSTNAP',  type: 'fixed', value: 5000, audience: 'public',   oncePerNapPass: true,  active: true, validUntil: null },
  { code: 'WELCOME10', type: 'percent', value: 10, audience: 'assigned', oncePerNapPass: false, active: true, validUntil: null, assignedTo: [1] },
  { code: 'LETO2025',  type: 'percent', value: 10, audience: 'public',   oncePerNapPass: false, active: true, validUntil: '2025-08-31' },
];

/**
 * Demo accounts (same as in docs/04a_data_model.md), password 123456.
 * ⚠ Only in the mock are passwords kept as plain text – the real backend stores scrypt hashes.
 */
export const demoUsers = [
  { id: 1, name: 'Tereza Nováková', email: 'napper@snoozebox.local', password: '123456', role: 'napper', isic: 'S420123456789A' },
  { id: 2, name: 'Martina Dvořáková', email: 'operator@snoozebox.local', password: '123456', role: 'operator', isic: null },
];

/** Demo NapPasses (in addition to the ones you create on the home page) */
export const demoNapPasses = [
  { code: 'NP-DEMO01', phone: '+420777111222', userId: 1 },     // Tereza (student)
  { code: 'NP-GUEST2', phone: '+420603555444', userId: null },  // guest, currently inside a pod
  { code: 'NP-PAID03', phone: '+421905333222', userId: null },  // guest, everything paid
  { code: 'NP-OPER04', phone: '+420777999000', userId: 2 },     // Martina (operator)
];

// ---- Demo stays, placed relative to "today" so the dates always look fresh ----
const pragueDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' });
/** e.g. pragueAt(-1, '22:00') = yesterday 22:00 in Prague (winter time, UTC+1 – fine for a demo) */
function pragueAt(dayOffset, hhmm) {
  const day = new Date(Date.now() + dayOffset * 86_400_000);
  return new Date(`${pragueDate.format(day)}T${hhmm}:00+01:00`);
}

export function demoSessions() {
  return [
    { id: 101, napPassCode: 'NP-DEMO01', location: 'Praha hlavní nádraží', pod: 'P3',
      startedAt: pragueAt(-1, '22:00'), endedAt: pragueAt(0, '08:00'), status: 'unpaid' },
    { id: 102, napPassCode: 'NP-GUEST2', location: 'Brno hlavní nádraží', pod: 'P3',
      startedAt: new Date(Date.now() - 65 * 60_000), endedAt: null, status: 'open' },
    { id: 103, napPassCode: 'NP-PAID03', location: 'Letiště Václava Havla – Terminál 1', pod: 'P2',
      startedAt: pragueAt(-2, '14:00'), endedAt: pragueAt(-2, '14:40'), status: 'paid',
      paidAt: pragueAt(-2, '14:45') },
    // Tereza's older stays (history on the account page)
    { id: 104, napPassCode: 'NP-DEMO01', location: 'Univerzitní kampus', pod: 'P2',
      startedAt: pragueAt(-4, '12:10'), endedAt: pragueAt(-4, '12:45'), status: 'paid',
      paidAt: pragueAt(-4, '12:50'), discountCode: 'STUDENT20' },
    { id: 105, napPassCode: 'NP-DEMO01', location: 'Brno hlavní nádraží', pod: 'P1',
      startedAt: pragueAt(-9, '06:30'), endedAt: pragueAt(-9, '07:50'), status: 'paid',
      paidAt: pragueAt(-9, '08:02') },
  ];
}

/** In mock mode every SMS code is this one (it is shown on screen as a hint). */
export const MOCK_SMS_CODE = '123456';
