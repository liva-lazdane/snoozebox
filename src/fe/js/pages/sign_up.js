// Logic for sign_up.html (FR-05): name, e-mail, password + verified phone number (BR-16)
import { initI18n, t } from '../i18n.js';
import { defineComponents, getCurrentUser } from '../components.js';
import { api } from '../api.js';
import { errorMessage, enhancePasswordFields, normalizePhone, storage } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('auth.signUpPageTitle');

const $ = (id) => document.getElementById(id);
if (getCurrentUser()) location.replace('account.html');
enhancePasswordFields();

let codeSentTo = null;   // phone the SMS code was sent to

$('send-code').addEventListener('click', async () => {
  $('form-error').textContent = '';
  const phone = normalizePhone($('phone').value);
  if (!phone) {
    $('form-error').textContent = t('errors.phone_invalid');
    return;
  }
  $('send-code').disabled = true;
  try {
    const result = await api.requestPhoneCode(phone);
    codeSentTo = phone;
    $('code-block').hidden = false;
    $('demo-code').hidden = !result.demoCode;
    if (result.demoCode) $('demo-code').textContent = t('napPass.demoCode', { code: result.demoCode });
    $('send-code').textContent = t('napPass.resend');
    $('code').focus();
  } catch (err) {
    $('form-error').textContent = errorMessage(err);
  } finally {
    setTimeout(() => { $('send-code').disabled = false; }, 3000);
  }
});

$('sign-up-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('button[type=submit]');
  const error = (code) => { $('form-error').textContent = t(`errors.${code}`); $('form-error').scrollIntoView({ block: 'center' }); };
  $('form-error').textContent = '';

  // Quick checks in the browser (the server checks everything again!)
  if (!$('name').value.trim()) return error('name_required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('email').value.trim())) return error('email_invalid');
  if ($('password').value.length < 8) return error('password_too_short');
  const phone = normalizePhone($('phone').value);
  if (!phone) return error('phone_invalid');
  if (codeSentTo !== phone) return error('code_not_sent');
  if (!/^\d{6}$/.test($('code').value.trim())) return error('code_invalid');

  button.disabled = true;
  try {
    const { napPassMoved } = await api.signUp({
      name: $('name').value, email: $('email').value, password: $('password').value,
      phone, code: $('code').value.trim(),
    });
    storage.set('myNapPass', null);   // the NapPass now lives in the account
    location.href = `account.html?welcome=${napPassMoved ? 'moved' : 'new'}`;
  } catch (err) {
    $('form-error').textContent = errorMessage(err);
    $('form-error').scrollIntoView({ block: 'center' });
    button.disabled = false;
  }
});
