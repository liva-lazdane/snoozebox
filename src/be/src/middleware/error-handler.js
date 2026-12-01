// Turns every error into the JSON form of the API contract: { "error": "<code>" }.
import { ApiError } from '../lib/errors.js';

// When the DATABASE refuses something (unique rule), we translate the constraint name
// into a friendly error code. The database is the last safety net (see docs/04a_data_model.md §4b).
const UNIQUE_CONSTRAINTS = {
  users_email_key: [409, 'email_taken'],
  users_isic_number_key: [409, 'isic_taken'],
  nap_passes_phone_key: [409, 'phone_taken'],
  nap_passes_user_id_key: [409, 'phone_taken'],
  sessions_one_open_per_pod: [409, 'pod_not_available'],
  sessions_one_open_per_nap_pass: [409, 'nappass_in_use'],
  discounts_code_key: [409, 'discount_code_taken'],
  reservations_one_active_per_nap_pass: [409, 'reservation_exists'],
};

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.code });
  }
  if (err.code === '23505' && UNIQUE_CONSTRAINTS[err.constraint]) {        // unique violation
    const [status, code] = UNIQUE_CONSTRAINTS[err.constraint];
    return res.status(status).json({ error: code });
  }
  if (err.code === '23514' || err.code === '22P02') {                      // check violation / bad number
    return res.status(400).json({ error: 'invalid_input' });
  }
  if (err.type === 'entity.parse.failed') {                                // broken JSON body
    return res.status(400).json({ error: 'invalid_json' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'too_large' });
  }
  // Unknown problem: log details on the server, but never send them to the browser
  console.error('Unexpected error:', err);
  res.status(500).json({ error: 'internal_error' });
}
