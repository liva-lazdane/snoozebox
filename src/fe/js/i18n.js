// Translations (ADR-12). Texts live in i18n/cs.json and i18n/en.json.
// In HTML:  <h1 data-i18n="home.title"></h1>
//           <input data-i18n-placeholder="..."> · <button data-i18n-aria-label="...">

const SUPPORTED = ['cs', 'en'];
const DEFAULT_LANG = 'cs';

let dict = {};
let currentLang = DEFAULT_LANG;

function readSavedLang() {
  try {
    const saved = localStorage.getItem('lang');
    return SUPPORTED.includes(saved) ? saved : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

/** Load the dictionary and translate the page. Call once at page start. */
export async function initI18n() {
  currentLang = readSavedLang();
  const res = await fetch(`i18n/${currentLang}.json`);
  dict = await res.json();
  document.documentElement.lang = currentLang;
  applyTranslations(document);
}

export function getLang() {
  return currentLang;
}

/** Switch language and reload the page. */
export function setLang(lang) {
  if (!SUPPORTED.includes(lang)) return;
  try { localStorage.setItem('lang', lang); } catch { /* private mode – ignore */ }
  location.reload();
}

/** t('home.freeOf', { free: 2, total: 6 }) → "2 z 6 volných" */
export function t(key, vars = {}) {
  let text = key.split('.').reduce((obj, part) => obj?.[part], dict);
  if (typeof text !== 'string') {
    console.warn('Missing translation:', key);
    return key;
  }
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, value);
  }
  return text;
}

/** Translate every element with data-i18n… attributes inside root. */
export function applyTranslations(root) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  });
}
