import { onDataChange } from './data.js';
import * as i18n from './i18n.js';
import { getSettings, updateSettings, getRoles, authenticatePin, setCurrentUser, clearCurrentUser, can } from './data.js';
import * as sync from './sync.js';
import * as lockRecovery from './lockRecovery.js';
import * as format from './format.js';

export const VERSION = '1.1.15';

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
    // dispose first, so Bootstrap resets the page scroll lock
    try { const inst = bootstrap.Modal.getInstance(m); if (inst) inst.dispose(); } catch (e) {}
    try { m.setAttribute('inert', ''); } catch (e) {}
    m.remove();
  });
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.remove());
  document.body.classList.remove('modal-open');
  document.body.style.removeProperty('overflow');
  document.body.style.removeProperty('padding-right');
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
    // hide Reports nav link for users without reports.view permission
    const reportsLink = nav.querySelector('a.app-nav__link[href="#/reports"]');
    if (reportsLink) reportsLink.style.display = can('reports.view') ? '' : 'none';
    // management screens are admin-only
    ['#/campaigns', '#/pledges', '#/branches', '#/expenses'].forEach((href) => {
      const link = nav.querySelector(`a.app-nav__link[href="${href}"]`);
      if (link) link.style.display = can('settings.access') ? '' : 'none';
    });
    // hide old #/donors link (merged into Members)
    const donorsLink = nav.querySelector('a.app-nav__link[href="#/donors"]');
    if (donorsLink) donorsLink.style.display = 'none';
  }
  updateScrollFades();
  if (!screen) return;
  try {
    await screen.render(container);
    if (typeof screen.mount === 'function') {
      const c = screen.mount(container);
      if (typeof c === 'function') currentCleanup = c;
    }
    try { i18n.applyTranslations(document.body); } catch (e) {}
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
  document.documentElement.setAttribute('data-bs-theme', effective);
}

export async function toggleTheme() {
  const s = await getSettings();
  const current = s.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  await updateSettings({ theme: next });
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.setAttribute('data-bs-theme', next);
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

// The lock screen never offers an unverified PIN reset.
// - A PIN unlocks directly.
// - Without a PIN, the stored recovery-code hash is required before a new PIN
//   can be set.
// - Without a recovery-code hash (registered before recovery codes existed),
//   a clearly marked one-time migration verifies biometrics once, creates a
//   recovery code and shows it before a new PIN is set.
export { biometricUnlock, showPinLock };
function showPinLock() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.id = 'pin-lock';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bs-body-bg,#fff);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = '<div class="card shadow p-4" id="pin-card" style="max-width:380px;width:100%;"></div>';
    document.body.appendChild(overlay);
    const card = overlay.querySelector('#pin-card');
    const tr = (k) => i18n.tr(k);
    const finish = (user) => {
      if (user) setCurrentUser(user);
      sessionStorage.setItem('dp_unlocked', '1');
      overlay.remove();
      resolve();
    };
    let step = 'pin';
    let issuedCode = '';

    const err = (msg) => { const el = card.querySelector('#pin-err'); if (el) el.textContent = msg || ''; };

    function issuedCodeBox() {
      if (!issuedCode) return '';
      return `<div class="alert alert-info py-2 small mt-3 mb-0">
        <div>${tr('Store this recovery code somewhere safe. It is shown only once and only its hash is saved.')}</div>
        <code class="d-block my-1" id="pin-issued-code">${issuedCode}</code>
        <button class="btn btn-outline-primary btn-sm" id="pin-issued-copy" type="button">${tr('Copy code')}</button>
      </div>`;
    }

    function bindIssuedCode() {
      const copy = card.querySelector('#pin-issued-copy');
      if (!copy) return;
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(issuedCode); copy.textContent = tr('Copied.'); }
        catch (e) { copy.textContent = tr('Select and copy the code.'); }
      });
    }

    async function draw() {
      const s = await getSettings();
      const roles = await getRoles();
      const hasRolePin = roles.some((r) => r && r.pin);
      const bio = hasBiometric();
      if (!s.pin && !hasRolePin) {
        if (step === 'pin' || step === 'recovery' || step === 'migrate') {
          step = s.bioRecoveryHash ? 'recovery' : (bio ? 'migrate' : 'blocked');
        }
      } else if (step === 'blocked') {
        step = 'pin';
      }
      const errLine = '<div class="text-danger small mt-2 text-center" id="pin-err"></div>';

      if (step === 'pin') {
        card.innerHTML = `
          <h2 class="h5 text-center mb-3">${tr('Enter PIN')}</h2>
          <input type="password" inputmode="numeric" class="form-control form-control-lg text-center" id="lock-pin-input" autocomplete="off">
          ${errLine}
          <button class="btn btn-primary w-100 mt-3" id="pin-ok">${tr('Unlock')}</button>
          ${bio ? `<button class="btn btn-outline-secondary w-100 mt-2" id="pin-bio">${tr('Unlock with biometrics')}</button>` : ''}
          ${s.bioRecoveryHash ? `<button class="btn btn-link btn-sm w-100 mt-1" id="pin-forgot">${tr('Forgot PIN? Use recovery code')}</button>` : ''}`;
        const input = card.querySelector('#lock-pin-input');
        const tryUnlock = async () => {
          const user = await authenticatePin(input.value.trim());
          if (user) finish(user);
          else { err(tr('Incorrect PIN')); input.value = ''; input.focus(); }
        };
        card.querySelector('#pin-ok').addEventListener('click', tryUnlock);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') tryUnlock(); });
        const bioBtn = card.querySelector('#pin-bio');
        if (bioBtn) bioBtn.addEventListener('click', async () => {
          if (await biometricUnlock()) finish({ name: 'Biometric', role: 'admin' });
          else err(tr('Biometric unlock failed.'));
        });
        const forgot = card.querySelector('#pin-forgot');
        if (forgot) forgot.addEventListener('click', () => { step = 'recovery'; draw(); });
        setTimeout(() => input.focus(), 50);
        return;
      }

      if (step === 'recovery') {
        card.innerHTML = `
          <h2 class="h5 text-center mb-2">${tr('Recovery code required')}</h2>
          <p class="small text-muted text-center mb-2">${tr('Biometric-only unlock no longer allows an unverified PIN reset. Enter the recovery code shown when biometrics were registered to set a new PIN.')}</p>
          <input type="text" class="form-control text-center text-uppercase" id="rec-input" placeholder="DPOS-XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false">
          ${errLine}
          <button class="btn btn-primary w-100 mt-3" id="rec-ok">${tr('Verify code')}</button>
          ${bio ? `<button class="btn btn-outline-secondary w-100 mt-2" id="rec-bio">${tr('Unlock with biometrics')}</button>` : ''}
          ${s.pin ? `<button class="btn btn-link btn-sm w-100 mt-1" id="rec-back">${tr('Back to PIN')}</button>` : ''}`;
        const input = card.querySelector('#rec-input');
        const verify = async () => {
          if (await lockRecovery.verifyRecoveryCode(input.value)) { step = 'newpin'; draw(); }
          else { err(tr('Invalid recovery code.')); input.value = ''; input.focus(); }
        };
        card.querySelector('#rec-ok').addEventListener('click', verify);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') verify(); });
        const bioBtn = card.querySelector('#rec-bio');
        if (bioBtn) bioBtn.addEventListener('click', async () => {
          if (await biometricUnlock()) finish({ name: 'Biometric', role: 'admin' });
          else err(tr('Biometric unlock failed.'));
        });
        const back = card.querySelector('#rec-back');
        if (back) back.addEventListener('click', () => { step = 'pin'; draw(); });
        setTimeout(() => input.focus(), 50);
        return;
      }

      if (step === 'migrate') {
        card.innerHTML = `
          <div class="alert alert-warning small py-2 mb-2">
            <strong>${tr('One-time migration')}</strong>
            <div>${tr('This device registered biometrics before recovery codes existed, so no recovery code is stored. There is no open PIN reset: verify with biometrics once to create a recovery code and set a new PIN.')}</div>
          </div>
          ${errLine}
          <button class="btn btn-primary w-100 mt-2" id="mig-bio">${tr('Verify with biometrics')}</button>`;
        card.querySelector('#mig-bio').addEventListener('click', async () => {
          if (!(await biometricUnlock())) { err(tr('Biometric unlock failed.')); return; }
          try {
            issuedCode = await lockRecovery.issueRecoveryCode();
            step = 'newpin';
            await draw();
          } catch (e) { err(tr('Could not create a recovery code.')); }
        });
        return;
      }

      if (step === 'blocked') {
        card.innerHTML = `
          <h2 class="h5 text-center mb-2">${tr('Locked')}</h2>
          <p class="small text-muted text-center mb-0">${tr('No PIN or recovery code is set on this device, so the lock cannot be opened here.')}</p>`;
        return;
      }

      card.innerHTML = `
        <h2 class="h5 text-center mb-2">${tr('Set a new PIN')}</h2>
        <p class="small text-muted text-center mb-2">${tr('A 4-8 digit PIN is required so the lock can be opened without biometrics.')}</p>
        <input type="password" inputmode="numeric" class="form-control form-control-lg text-center" id="pin-new" autocomplete="off">
        ${errLine}
        <button class="btn btn-primary w-100 mt-3" id="pin-set">${tr('Set PIN & unlock')}</button>
        ${issuedCodeBox()}`;
      bindIssuedCode();
      const input = card.querySelector('#pin-new');
      const save = async () => {
        const val = input.value.trim();
        if (!/^\d{4,8}$/.test(val)) { err(tr('PIN must be 4-8 digits.')); input.focus(); return; }
        await updateSettings({ pin: val });
        finish({ name: 'Owner', role: 'admin' });
      };
      card.querySelector('#pin-set').addEventListener('click', save);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      setTimeout(() => input.focus(), 50);
    }

    draw();
  });
}

let swRegistration = null;
let updateReloading = false;

function showUpdateBanner() {
  if (document.getElementById('update-banner')) return;
  const b = document.createElement('div');
  b.id = 'update-banner';
  b.className = 'position-fixed top-0 start-50 translate-middle-x mt-2 p-2';
  b.style.zIndex = '1090';
  b.innerHTML = `<div class="alert alert-info shadow-sm py-2 px-3 mb-0">${i18n.tr('A new version is ready.')}\n    <button class="btn btn-sm btn-primary ms-2" id="reload-app" type="button">${i18n.tr('Reload')}</button></div>`;
  document.body.appendChild(b);
  b.querySelector('#reload-app').addEventListener('click', () => applyUpdateAndReload());
}

// Ask the waiting worker to take over, then reload once. If no worker is
// waiting, reload directly.
async function applyUpdateAndReload() {
  if (updateReloading) return;
  updateReloading = true;
  const btn = document.getElementById('reload-app');
  if (btn) { btn.disabled = true; btn.textContent = i18n.tr('Reloading…'); }
  try {
    const waiting = swRegistration && swRegistration.waiting;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      // The worker change reloads the page. Keep a fallback timer, in case
      // the browser does not send the change event.
      setTimeout(() => location.reload(), 1500);
      return;
    }
  } catch (e) { console.error(e); }
  location.reload();
}

// Pending-sync prompt. On reconnect we ask the user to back up or merge
// instead of uploading a full backup automatically.
let syncPromptEl = null;
let syncPromptOffline = false;
let syncStatusRefresh = () => {};

function hideSyncPrompt() {
  if (syncPromptEl && syncPromptEl.parentNode) syncPromptEl.parentNode.removeChild(syncPromptEl);
  syncPromptEl = null;
}

function syncReason(r) {
  const reason = r && r.reason;
  if (reason === 'offline') return i18n.tr('You are offline.');
  if (reason === 'not-connected') return i18n.tr('Connect to Google Drive in Settings first.');
  if (reason === 'upload-failed') return i18n.tr('Upload failed:') + ' ' + (r.error || '');
  if (reason === 'merge-failed') return i18n.tr('Merge stopped. Nothing was uploaded.') + ' ' + (r.error || '');
  if (reason === 'encryption-locked') return i18n.tr('Cloud encryption is on, but there is no passphrase for this session. Enter the cloud passphrase or recover the device key, then try again.') + ' ' + i18n.tr('Nothing was uploaded.');
  return i18n.tr('Could not sync.');
}

function showSyncPrompt(count, offline) {
  const isOffline = !!offline;
  // The offline note changes the banner, so build it again when that state
  // changes. Only the count is updated in place.
  if (syncPromptEl && syncPromptEl.parentNode && isOffline === syncPromptOffline) {
    const t = syncPromptEl.querySelector('[data-sync-count]');
    if (t) t.textContent = count + ' donation' + (count === 1 ? '' : 's') + ' saved offline.';
    return;
  }
  hideSyncPrompt();
  syncPromptOffline = isOffline;
  const b = document.createElement('div');
  b.id = 'sync-prompt';
  b.className = 'position-fixed start-0 end-0 p-2';
  b.style.zIndex = '1085';
  // Sit below the sticky header, so the app title stays readable.
  const header = document.querySelector('.app-header');
  b.style.top = ((header && header.offsetHeight) || 0) + 'px';
  const off = isOffline ? ' disabled' : '';
  b.innerHTML = `<div class="alert alert-info shadow-sm py-2 px-3 mb-0">
    <div class="small" data-sync-count>${count} donation${count === 1 ? '' : 's'} saved offline.</div>
    ${isOffline ? `<div class="small text-muted" data-sync-offline>${i18n.tr('A backup needs a connection.')}</div>` : ''}
    <div class="d-flex flex-wrap gap-2 mt-2">
      <button class="btn btn-sm btn-primary text-nowrap" id="sync-backup" type="button"${off}>${i18n.tr('Back up now')}</button>
      ${can('backup.manage') ? `<button class="btn btn-sm btn-outline-primary text-nowrap" id="sync-merge" type="button"${off}>${i18n.tr('Merge')}</button>` : ''}
      <button class="btn btn-sm btn-outline-secondary text-nowrap" id="sync-later" type="button">${i18n.tr('Later')}</button>
    </div>
  </div>`;
  document.body.appendChild(b);
  syncPromptEl = b;
  b.querySelector('#sync-later').addEventListener('click', hideSyncPrompt);
  const bu = b.querySelector('#sync-backup');
  if (bu) bu.addEventListener('click', async () => {
    bu.disabled = true;
    const r = await sync.backupPending();
    bu.disabled = false;
    if (r && r.ok) hideSyncPrompt(); else alert(syncReason(r));
    syncStatusRefresh();
  });
  const mg = b.querySelector('#sync-merge');
  if (mg) mg.addEventListener('click', async () => {
    mg.disabled = true;
    const r = await sync.mergePending();
    mg.disabled = false;
    if (r && r.ok) hideSyncPrompt(); else alert(syncReason(r));
    syncStatusRefresh();
  });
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
  sync,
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
    clearCurrentUser();
    await showPinLock();
  }, 15000);
}

export async function restartAutoLock() {
  const s = await getSettings();
  startAutoLock(s);
}

// Lock the app and clear the acting user, so the next person can sign in.
async function appLock() {
  sessionStorage.removeItem('dp_unlocked');
  clearCurrentUser();
  await showPinLock();
}
window.App.lock = appLock;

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
      await showPinLock();
    }
    startAutoLock(s);
  } catch (e) { console.error(e); }
  const nav = document.getElementById('app-nav');
  if (nav) {
    nav.addEventListener('scroll', updateScrollFades, { passive: true });
    window.addEventListener('resize', updateScrollFades);
    updateScrollFades();
  }
  // offline / sync status indicator
  const syncEl = document.getElementById('sync-status');
  const updateSyncStatus = () => {
    if (!syncEl) return;
    const n = sync.pendingCount();
    if (!sync.isOnline()) { syncEl.textContent = 'Offline' + (n ? ' (' + n + ' pending)' : ''); syncEl.className = 'small text-warning ms-2'; if (n) showSyncPrompt(n, true); else hideSyncPrompt(); }
    else if (n) { syncEl.textContent = n + ' pending sync'; syncEl.className = 'small text-info ms-2'; showSyncPrompt(n, false); }
    else { syncEl.textContent = ''; syncEl.className = 'small text-muted ms-2'; hideSyncPrompt(); }
  };
  syncStatusRefresh = updateSyncStatus;
  sync.onStatusChange(updateSyncStatus);
  sync.onPendingChange(updateSyncStatus);
  if (syncEl) syncEl.style.cursor = 'pointer';
  if (syncEl) syncEl.addEventListener('click', () => {
    const n = sync.pendingCount();
    if (n) showSyncPrompt(n, !sync.isOnline());
    else sync.flush().then(updateSyncStatus).catch(() => {});
  });
  updateSyncStatus();
  // register service worker
  if ('serviceWorker' in navigator) {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register('./sw.js');
      swRegistration = reg;
      const markUpdateReady = () => {
        if (navigator.serviceWorker.controller) showUpdateBanner();
      };
      // An update may already be waiting when the page loads.
      if (reg.waiting) markUpdateReady();
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed') markUpdateReady();
        });
      });
      // A new worker took over: reload once, so the page uses the new files.
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        // The first install also fires this event. Reload only when a worker
        // was already in control, or when the user asked for the reload.
        if (!updateReloading && !hadController) return;
        updateReloading = true;
        location.reload();
      });
      // Look for a new version on load, when the app becomes visible, and
      // once an hour. A terminal that is open all day gets the fix on the
      // same day.
      const checkForUpdate = () => { try { reg.update(); } catch (e) {} };
      setTimeout(checkForUpdate, 5000);
      setInterval(checkForUpdate, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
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
  const [home, donate, receipts, members, till, reports, settings, verify, campaigns, pledges, branches, expenses] = await Promise.all([
    import('./screens/home.js'), import('./screens/donate.js'), import('./screens/receipts.js'),
    import('./screens/members.js'), import('./screens/till.js'), import('./screens/reports.js'),
    import('./screens/settings.js'), import('./screens/verify.js'),
    import('./screens/campaigns.js'), import('./screens/pledges.js'), import('./screens/branches.js'), import('./screens/expenses.js'),
  ]);
  registerRoute('#/', home);
  registerRoute('#/donate', donate);
  registerRoute('#/receipts', receipts);
  registerRoute('#/members', members);
  registerRoute('#/till', till);
  registerRoute('#/reports', reports);
  registerRoute('#/settings', settings);
  registerRoute('#/verify', verify);
  registerRoute('#/campaigns', campaigns);
  registerRoute('#/pledges', pledges);
  registerRoute('#/branches', branches);
  registerRoute('#/expenses', expenses);
  if (!location.hash) location.hash = '#/';
  await renderCurrent();
  // scheduled cloud auto-backup (best-effort)
  import('./cloudBackup.js').then((m) => {
    try { m.autoBackupIfNeeded(); } catch (e) {}
    setInterval(() => { try { m.autoBackupIfNeeded(); } catch (e) {} }, 60 * 60 * 1000);
  }).catch(() => {});
});

export { renderCurrent as _renderCurrent };
