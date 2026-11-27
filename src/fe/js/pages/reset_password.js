// Logic for reset_password.html?token=… (FR-07)
import { initI18n, t } from '../i18n.js';
import { defineComponents } from '../components.js';
import { api } from '../api.js';
import { errorMessage, enhancePasswordFields, getQueryParam } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('auth.resetPageTitle');

const $ = (id) => document.getElementById(id);
enhancePasswordFields();
const token = getQueryParam('token');

if (!token) {
  $('form-error').textContent = t('errors.token_invalid');
  $('reset-form').querySelector('button[type=submit]').disabled = true;
}

$('reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('form-error').textContent = '';
  if ($('password').value.length < 8) return void ($('form-error').textContent = t('errors.password_too_short'));
  if ($('password').value !== $('password2').value) return void ($('form-error').textContent = t('errors.passwords_differ'));
  const button = e.target.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await api.resetPassword(token, $('password').value);
    location.href = 'sign_in.html?flash=passwordChanged';
  } catch (err) {
    $('form-error').textContent = errorMessage(err);
    button.disabled = false;
  }
});
