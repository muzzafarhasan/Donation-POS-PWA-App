export const LOCALES = ['en', 'ur'];
const dict = {
  en: {},
  ur: {},
};
let current = 'en';
export function setLocale(l) { current = LOCALES.includes(l) ? l : 'en'; }
export function getLocale() { return current; }
export function t(key) { return (dict[current] && dict[current][key]) || key; }
export function registerTranslations(locale, map) { if (!dict[locale]) dict[locale] = {}; Object.assign(dict[locale], map); }