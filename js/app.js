import { onDataChange } from './data.js';
import * as i18n from './i18n.js';
import { getSettings, updateSettings, hashPin } from './data.js';
import * as format from './format.js';

export const VERSION = '1.1.10';

const routes = new Map();
let currentCleanup = null;
let currentScreen = null;

export function registerRoute(path, screenModule) {
  routes.set(path, screenModule);
}

function basePath(hash) {
  const h = hash || location.hash || '#/';
  const q = h.indexOf('?');
  return q >= 0 ? h.slice(0, q) : h;
}

function queryParams(hash) {
  const h = hash || location.hash || '';
  const q = h.indexOf('?');
  if (q < 0) return new URLSearchParams();
  return new URLSearchParams(h.slice(q + 1));
}


export async function navigate(path) {
  if (path && path !== location.hash) {
    location.hash = path;
  } else {
    await renderCurrent();
  }
}

async function renderCurrent() {
  const bp = basePath();
  const screen = routes.get(bp) || routes.get('#/');
  const container = document.getElementById('app');
  if (!container) return;
  if (typeof currentCleanup === 'function') {
    try { currentCleanup(); } catch (e) { console.error(e); }
    currentCleanup = null;
  }
  // move focus out of any modal and mark inert before removing, to avoid
  // aria-hidden accessibility warnings when a descendant retains focus
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === 'function') {
    const inModal = active.closest && active.closest('.modal');
    if (inModal) active.blur();
  }
  document.querySelectorAll('.modal').forEach((m) => {
    try { m.setAttribute('inert', ''); } catch (e) {}
    m.remove();
  });
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
  document.body.classList.remove('modal-open');
  container.innerHTML = '';
  currentScreen = screen;
  const title = screen && screen.title ? screen.title : 'Donation POS';
  document.title = title + ' — Donation POS';
  // active nav
  const nav = document.getElementById('app-nav');
  if (nav) {
    nav.querySelectorAll('a.app-nav__link').forEach((a) => {
      const href = a.getAttribute('href');
      if (href === bp) {
        a.setAttribute('aria-current', 'page');
        a.classList.add('active');
      } else {
        a.removeAttribute('aria-current');
        a.classList.remove('active');
      }
    });
    const active = nav.querySelector('a.app-nav__link[aria-current="page"]');
    if (active) {
      try { active.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch (e) { active.scrollIntoView(); }
    }
  }
  updateScrollFades();
  if (!screen) return;
  try {
    await screen.render(container);
    if (typeof screen.mount === 'function') {
      const c = screen.mount(container);
      if (typeof c === 'function') currentCleanup = c;
    }
    try { i18n.applyTranslations(container); } catch (e) {}
    try { i18n.applyTranslations(document.getElementById('app-nav')); } catch (e) {}
  } catch (e) {
    console.error(e);
    container.innerHTML = '<div class="alert alert-danger m-3">Failed to load screen.</div>';
  }
}

function updateScrollFades() {
  const nav = document.getElementById('app-nav');
  if (!nav) return;
  const atStart = nav.scrollLeft <= 1;
  const atEnd = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 1;
  nav.classList.toggle('is-scroll-start', atStart);
  nav.classList.toggle('is-scroll-end', atEnd);
}

let themeCache = null;
async function applyStoredTheme() {
  const s = await getSettings();
  themeCache = s.theme;
  const effective = themeCache || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', effective);
}

export async function toggleTheme() {
  const s = await getSettings();
  const current = s.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  await updateSettings({ theme: next });
  document.documentElement.setAttribute('data-theme', next);
}

function b64urlToBuf(s) {
  const b = (s || '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - b.length % 4) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function hasBiometric() {
  try { return !!localStorage.getItem('dp_bio_cred'); } catch (e) { return false; }
}

async function biometricUnlock() {
  const raw = localStorage.getItem('dp_bio_cred');
  if (!raw) return false;
  try {
    let id = raw;
    try { id = JSON.parse(raw); } catch (e) {}
    await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ id: b64urlToBuf(id), type: 'public-key' }],
      timeout: 60000,
      userVerification: 'preferred',
    } });
    return true;
  } catch (e) { return false; }
}

function showPinLock(pin) {
  return new Promise((resolve) => {
    const hasPin = !!pin;
    const overlay = document.createElement('div');
    overlay.id = 'pin-lock';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bs-body-bg,#fff);display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `
      <div class="card shadow p-4" style="max-width:340px;width:90%;">
        <h2 class="h5 text-center mb-3">${hasPin ? i18n.tr('Enter PIN') : i18n.tr('Set a recovery PIN')}</h2>
        ${hasPin
          ? '<input type="password" inputmode="numeric" class="form-control form-control-lg text-center" id="pin-input" autocomplete="off">'
          : '<p class="small text-muted text-center">' + i18n.tr('Biometric unlock is unavailable. Set a 4-8 digit recovery PIN to continue.') + '</p><input type="password" inputmode="numeric" class="form-control form-control-lg text-center" id="pin-new" autocomplete="off">'}
        <div class="text-danger small mt-2 text-center" id="pin-err"></div>
        <button class="btn btn-primary w-100 mt-3" id="${hasPin ? 'pin-ok' : 'pin-set'}">${hasPin ? i18n.tr('Unlock') : i18n.tr('Set PIN & unlock')}</button>
        ${hasBiometric() ? '<button class="btn btn-outline-secondary w-100 mt-2" id="pin-bio">' + i18n.tr('Unlock with biometrics') + '</button>' : ''}
      </div>`;
    document.body.appendChild(overlay);
    const err = overlay.querySelector('#pin-err');
    const bio = overlay.querySelector('#pin-bio');
    const finish = () => { sessionStorage.setItem('dp_unlocked', '1'); overlay.remove(); resolve(); };
    if (hasPin) {
      const input = overlay.querySelector('#pin-input');
      const ok = overlay.querySelector('#pin-ok');
      const tryUnlock = async () => {
        const h = await hashPin(input.value.trim());
        if (h && h === pin) finish();
        else { err.textContent = i18n.tr('Incorrect PIN'); input.value = ''; input.focus(); }
      };
      ok.addEventListener('click', tryUnlock);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') tryUnlock(); });
      setTimeout(() => input.focus(), 50);
    } else {
      const input = overlay.querySelector('#pin-new');
      const set = overlay.querySelector('#pin-set');
      const setPin = async () => {
        const val = input.value.trim();
        if (!/^\d{4,8}$/.test(val)) { err.textContent = i18n.tr('PIN must be 4-8 digits.'); input.focus(); return; }
        await updateSettings({ pin: val });
        finish();
      };
      set.addEventListener('click', setPin);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') setPin(); });
      setTimeout(() => input.focus(), 50);
    }
    if (bio) bio.addEventListener('click', async () => {
      const good = await biometricUnlock();
      if (good) finish();
      else { err.textContent = i18n.tr('Biometric unlock failed.'); }
    });
  });
}

function showUpdateBanner() {
  if (document.getElementById('update-banner')) return;
  const b = document.createElement('div');
  b.id = 'update-banner';
  b.className = 'position-fixed top-0 start-50 translate-middle-x mt-2 p-2';
  b.style.zIndex = '1090';
  b.innerHTML = '<div class="alert alert-info shadow-sm py-2 px-3 mb-0">Update available. <button class="btn btn-sm btn-primary ms-2" id="reload-app">Reload</button></div>';
  document.body.appendChild(b);
  document.getElementById('reload-app').addEventListener('click', () => location.reload());
}

window.App = {
  VERSION,
  navigate,
  toggleTheme,
  restartAutoLock,
  renderCurrent,
  basePath,
  queryParams,
  data: null,
  format,
};

// wire data accessors lazily
import('./data.js').then((m) => {
  window.App.data = m;
});

onDataChange(async () => {
  // re-render visible screen on data mutations
  await renderCurrent();
});

window.addEventListener('hashchange', () => { renderCurrent(); });

// Accessibility: before a Bootstrap modal is hidden, move focus out of it and
// mark it inert so aria-hidden does not conflict with a focused descendant.
document.addEventListener('hide.bs.modal', (e) => {
  const modal = e && e.target;
  const active = document.activeElement;
  if (modal && active && modal.contains && modal.contains(active) && typeof active.blur === 'function') {
    active.blur();
  }
  if (modal && typeof modal.setAttribute === 'function') {
    try { modal.setAttribute('inert', ''); } catch (err) {}
  }
}, true);
document.addEventListener('show.bs.modal', (e) => {
  const modal = e && e.target;
  if (modal && typeof modal.removeAttribute === 'function') {
    try { modal.removeAttribute('inert'); } catch (err) {}
  }
}, true);
let autoLockTimer = null;
let autoLockLast = Date.now();
let autoLockBound = false;
function autoLockBump() { autoLockLast = Date.now(); }
function startAutoLock(settings) {
  if (autoLockTimer) { clearInterval(autoLockTimer); autoLockTimer = null; }
  const minutes = Number.isInteger(settings.autoLockMinutes) ? settings.autoLockMinutes : 5;
  autoLockLast = Date.now();
  if (minutes <= 0) return;
  if (!autoLockBound) {
    ['pointerdown', 'keydown', 'touchstart', 'visibilitychange'].forEach((ev) => {
      document.addEventListener(ev, autoLockBump, { passive: true });
    });
    autoLockBound = true;
  }
  autoLockTimer = setInterval(async () => {
    if (Date.now() - autoLockLast < minutes * 60 * 1000) return;
    autoLockLast = Date.now();
    if (!sessionStorage.getItem('dp_unlocked')) return;
    const s = await getSettings();
    if (!s.pin && !hasBiometric()) return;
    sessionStorage.removeItem('dp_unlocked');
    await showPinLock(s.pin || '');
  }, 15000);
}

export async function restartAutoLock() {
  const s = await getSettings();
  startAutoLock(s);
}

window.addEventListener('DOMContentLoaded', async () => {
  await applyStoredTheme();
  try {
    const s = await getSettings();
    i18n.setLocale(s.lang || 'en');
    document.documentElement.dir = s.lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = s.lang === 'ur' ? 'ur' : 'en';
  } catch (e) {}
  try { const s = await getSettings(); if (s.kioskMode) document.body.classList.add('kiosk'); } catch (e) {}
  // PIN lock + auto-lock
  try {
    const s = await getSettings();
    if ((s.pin || hasBiometric()) && sessionStorage.getItem('dp_unlocked') !== '1') {
      await showPinLock(s.pin);
    }
    startAutoLock(s);
  } catch (e) { console.error(e); }
  const nav = document.getElementById('app-nav');
  if (nav) {
    nav.addEventListener('scroll', updateScrollFades, { passive: true });
    window.addEventListener('resize', updateScrollFades);
    updateScrollFades();
  }
  // register service worker
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner();
          }
        });
      });
    } catch (e) { console.error(e); }
  }
  // capture install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.App.deferredInstall = e;
    document.dispatchEvent(new CustomEvent('installavailable'));
  });
  // register routes
  const [home, donate, receipts, donors, till, reports, settings, verify] = await Promise.all([
    import('./screens/home.js'), import('./screens/donate.js'), import('./screens/receipts.js'),
    import('./screens/donors.js'), import('./screens/till.js'), import('./screens/reports.js'),
    import('./screens/settings.js'), import('./screens/verify.js'),
  ]);
  registerRoute('#/', home);
  registerRoute('#/donate', donate);
  registerRoute('#/receipts', receipts);
  registerRoute('#/donors', donors);
  registerRoute('#/till', till);
  registerRoute('#/reports', reports);
  registerRoute('#/settings', settings);
  registerRoute('#/verify', verify);
  if (!location.hash) location.hash = '#/';
  await renderCurrent();
  // scheduled cloud auto-backup (best-effort)
  import('./cloudBackup.js').then((m) => {
    try { m.autoBackupIfNeeded(); } catch (e) {}
    setInterval(() => { try { m.autoBackupIfNeeded(); } catch (e) {} }, 60 * 60 * 1000);
  }).catch(() => {});
});

export { renderCurrent as _renderCurrent };
