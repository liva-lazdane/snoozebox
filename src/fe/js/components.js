// Shared page parts as Web Components (ADR-03).
// They use the normal page CSS (no Shadow DOM) so style.css applies.
import { t, getLang, setLang } from './i18n.js';
import { api, isMock } from './api.js';

/** The signed-in user (or null). Loaded once per page in defineComponents(). */
let currentUser = null;
export const getCurrentUser = () => currentUser;
import qrcode from '../vendor/qrcode-generator/qrcode.js';

/**
 * The SnoozeBox mark: a pod (arch shape) with a crescent moon inside and two little "z".
 * Colours are fixed so the logo looks the same everywhere.
 */
export const LOGO_MARK_SVG = `
  <svg class="logo-mark" viewBox="0 0 52 48" aria-hidden="true" focusable="false">
    <path d="M4 46V24a19 19 0 0 1 38 0v22z" fill="#ffc857"/>
    <path d="M11 46V25a12 12 0 0 1 24 0v21z" fill="#15123b"/>
    <circle cx="23" cy="31" r="7.5" fill="#ffc857"/>
    <circle cx="26.5" cy="28.2" r="6.6" fill="#15123b"/>
    <path d="M39 3h7l-7 8h7" fill="none" stroke="#f6f1e4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M44.5 14h4.5l-4.5 5h4.5" fill="none" stroke="#f6f1e4" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;

const LOGO_HTML = `${LOGO_MARK_SVG}<span class="logo-word">Snooze<em>Box</em></span>`;

/** <sb-header> – logo, menu, language switch */
class SbHeader extends HTMLElement {
  connectedCallback() {
    const lang = getLang();
    const here = location.pathname.split('/').pop();
    const link = (href, key) =>
      `<a href="${href}"${here === href ? ' aria-current="page"' : ''}>${t(key)}</a>`;
    this.innerHTML = `
      <header class="site-header">
        <div class="inner">
          <a class="logo" href="home.html" aria-label="SnoozeBox – ${t('nav.home')}">${LOGO_HTML}</a>
          <nav class="site-nav" aria-label="${t('nav.label')}">
            ${link('prices.html', 'nav.prices')}
            ${link('pay.html', 'nav.pay')}
            <a href="account.html#reservations">${t('nav.reserve')}</a>
            ${currentUser?.role === 'operator' ? link('dashboard.html', 'nav.dashboard') : ''}
            ${currentUser ? link('account.html', 'nav.account') : link('sign_in.html', 'nav.signIn')}
            <div class="lang-switch" role="group" aria-label="${t('nav.language')}">
              <button type="button" data-lang="cs" aria-pressed="${lang === 'cs'}">CZ</button>
              <button type="button" data-lang="en" aria-pressed="${lang === 'en'}">EN</button>
            </div>
          </nav>
        </div>
      </header>`;
    this.querySelectorAll('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => setLang(btn.dataset.lang));
    });
  }
}

/** <sb-footer> */
class SbFooter extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <footer class="site-footer">
        <div class="inner">
          <div>
            <a class="logo" href="home.html">${LOGO_HTML}</a>
            <p style="margin:12px 0 0">${t('footer.tagline')}<br>${t('footer.demo')}</p>
          </div>
          <p class="footer-word" aria-hidden="true">${t('footer.bigWord')}</p>
        </div>
      </footer>
      ${isMock ? `<div class="mock-badge" title="USE_MOCK = true">${t('common.mockBadge')}</div>` : ''}`;
  }
}

/** <sb-mark> – just the logo icon */
class SbMark extends HTMLElement {
  connectedCallback() {
    this.innerHTML = LOGO_MARK_SVG;
  }
}

/** <sb-qr code="NP-7K3QX9"> – draws a QR code as SVG */
class SbQr extends HTMLElement {
  static observedAttributes = ['code'];

  attributeChangedCallback() {
    this.render();
  }

  connectedCallback() {
    this.render();
  }

  render() {
    const code = this.getAttribute('code');
    if (!code) { this.innerHTML = ''; return; }
    const qr = qrcode(0, 'M');          // 0 = choose size automatically, M = medium error correction
    qr.addData(code);
    qr.make();
    this.innerHTML = `<div class="qr-box">${qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true, alt: code })}</div>`;
  }
}

/**
 * Call once per page, AFTER initI18n(), so the components can use translations.
 * Also finds out who is signed in (the header needs it).
 */
export async function defineComponents() {
  try { currentUser = await api.getMe(); } catch { currentUser = null; }
  customElements.define('sb-header', SbHeader);
  customElements.define('sb-footer', SbFooter);
  customElements.define('sb-mark', SbMark);
  customElements.define('sb-qr', SbQr);
}
