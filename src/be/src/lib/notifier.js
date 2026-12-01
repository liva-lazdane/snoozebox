// SMS and e-mail "sending" – a stub (ADR-11). Messages are written to the server log.
// A real SMS / e-mail service could be plugged in here later without changing anything else.

export function sendSms(phone, text) {
  console.log(`[SMS stub] to ${phone}: ${text}`);
}

export function sendEmail(to, subject, text) {
  console.log(`[E-mail stub] to ${to} | ${subject} | ${text}`);
}
