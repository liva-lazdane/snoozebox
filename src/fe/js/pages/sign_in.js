// Logic for sign_in.html (FR-06)
import { initI18n, t } from '../i18n.js';
import { defineComponents, getCurrentUser } from '../components.js';
import { api, isMock } from '../api.js';
import { errorMessage, enhancePasswordFields, safeNext, getQueryParam } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('auth.signInPageTitle');

const $ = (id) => document.getElementById(id);
const next = safeNext('account.html');

// Already signed in? Go on.
if (getCurrentUser()) location.replace(next);

enhancePasswordFields();

// Messages from other pages, e.g. after a password reset
const flash = getQueryParam('flash');
if (flash && ['passwordChanged', 'signedOut', 'signInFirst'].includes(flash)) {
  $('flash').textContent = t(`auth.flash.${flash}`);
  $('flash').hidden = false;
}

// Demo accounts (mock mode only): click fills the form
$('demo-accounts').hidden = !isMock;
document.querySelectorAll('[data-email]').forEach((btn) => btn.addEventListener('click', () => {
  $('email').value = btn.dataset.email;
  $('password').value = '123456';
  $('password').focus();
}));

$('sign-in-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('button[type=submit]');
  $('form-error').textContent = '';
  if (!$('email').value.trim() || !$('password').value) {
    $('form-error').textContent = t('errors.fields_required');
    return;
  }
  button.disabled = true;
  try {
    await api.signIn($('email').value, $('password').value);
    location.href = next;
  } catch (err) {
    $('form-error').textContent = errorMessage(err);
    $('password').value = '';
    $('password').focus();
    button.disabled = false;
  }
});
