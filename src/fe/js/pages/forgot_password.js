// Logic for forgot_password.html (FR-07)
import { initI18n, t } from '../i18n.js';
import { defineComponents } from '../components.js';
import { api } from '../api.js';
import { errorMessage } from '../utils.js';

await initI18n();
await defineComponents();
document.title = t('auth.forgotPageTitle');

const $ = (id) => document.getElementById(id);

$('forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('form-error').textContent = '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('email').value.trim())) {
    $('form-error').textContent = t('errors.email_invalid');
    return;
  }
  const button = e.target.querySelector('button');
  button.disabled = true;
  try {
    const { demoLink } = await api.requestPasswordReset($('email').value);
    // Same message whether the account exists or not (privacy)
    $('forgot-form').hidden = true;
    $('sent').hidden = false;
    // Demo only: no real e-mail, so we show the link here (the real backend writes it to the log)
    if (demoLink) {
      $('demo-link').hidden = false;
      $('demo-link-a').href = demoLink;
    }
  } catch (err) {
    $('form-error').textContent = errorMessage(err);
    button.disabled = false;
  }
});
