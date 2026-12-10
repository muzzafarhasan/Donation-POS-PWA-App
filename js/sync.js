// Offline capture + sync helper.
// Donations are always saved locally first (IndexedDB). When the device is
// offline we record their ids in a pending list. When connectivity returns the
// app asks the user to back up or merge; the pending list is cleared only after
// a successful upload, so a reconnect never creates a backup on its own.

const PENDING_KEY = 'dp_pending_sync';

function readPending() {
  try { const v = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}
function writePending(arr) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(arr || [])); } catch (e) {}
}

export function isOnline() {
  return (typeof navigator === 'undefined') ? true : navigator.onLine !== false;
}

const statusListeners = new Set();
const pendingListeners = new Set();

export function onStatusChange(cb) { statusListeners.add(cb); return () => statusListeners.delete(cb); }
export function onPendingChange(cb) { pendingListeners.add(cb); return () => pendingListeners.delete(cb); }

function notifyStatus() { for (const cb of statusListeners) try { cb(isOnline()); } catch (e) {} }
function notifyPending() { for (const cb of pendingListeners) try { cb(pendingCount()); } catch (e) {} }

export function markPending(id) {
  if (!id) return;
  const arr = readPending();
  if (!arr.includes(id)) { arr.push(id); writePending(arr); notifyPending(); }
}

export function removePending(id) {
  if (!id) return;
  const arr = readPending();
  const next = arr.filter((x) => x !== id);
  if (next.length !== arr.length) { writePending(next); notifyPending(); }
}

export function clearPending() { writePending([]); notifyPending(); }
export function pendingIds() { return readPending(); }
export function pendingCount() { return readPending().length; }

// Reports whether pending donations still need a user action. It never
// uploads, so a reconnect cannot create a fresh backup file on its own.
export async function flush() {
  const ids = readPending();
  if (!isOnline()) return { ok: false, reason: 'offline', count: ids.length };
  if (!ids.length) return { ok: true, count: 0 };
  try {
    const cb = await import('./cloudBackup.js');
    if (typeof cb.isConnected === 'function' && cb.isConnected()) {
      return { ok: false, reason: 'pending', count: ids.length };
    }
  } catch (e) { console.error(e); }
  return { ok: false, reason: 'not-connected', count: ids.length };
}

// Uploads the current data (which includes the pending donations) and clears
// the pending list only after the upload succeeds. `prepare` runs before the
// export so a merge can fold cloud data into the local copy first.
// The upload uses the same plan as a scheduled backup (device key, key
// envelope and Keep rotation), so a merge is encrypted and rotated the same way.
async function uploadPending(prepare) {
  if (!isOnline()) return { ok: false, reason: 'offline' };
  const ids = readPending();
  const cb = await import('./cloudBackup.js');
  if (!(typeof cb.isConnected === 'function' && cb.isConnected())) {
    return { ok: false, reason: 'not-connected', count: ids.length };
  }
  try {
    const dataMod = await import('./data.js');
    let plan = { pass: cb.getSessionPassphrase ? cb.getSessionPassphrase() : '', keyEnvelope: null, locked: false };
    if (typeof cb.getUploadPlan === 'function') plan = await cb.getUploadPlan();
    if (plan.locked) {
      // Encryption is on but the device key is locked and no passphrase is set.
      // Do not upload a plain copy in place of an encrypted one.
      try { await dataMod.audit('cloud.backup.skipped', { reason: 'sync: encrypted, no passphrase' }); } catch (e) {}
      return { ok: false, reason: 'encryption-locked', count: ids.length };
    }
    if (typeof prepare === 'function') {
      // A prepare step can stop the sync by returning a result object. In that
      // case nothing is uploaded and the pending list stays as it is.
      const stop = await prepare(dataMod, cb, plan);
      if (stop) return stop;
    }
    const backup = await dataMod.exportBackup();
    await cb.uploadBackup(backup, plan.pass || undefined, { keyEnvelope: plan.keyEnvelope, retention: plan.retention });
    clearPending();
    return { ok: true, count: ids.length };
  } catch (e) {
    console.error(e);
    return { ok: false, reason: 'upload-failed', error: e && e.message ? e.message : String(e) };
  }
}

// The user chose "Back up now": one upload covers all pending donations.
export function backupPending() { return uploadPending(null); }

// The user chose "Merge": pull the latest cloud backup into the local copy,
// then upload the combined data as a single backup. If the cloud copy cannot
// be listed, downloaded or checked, the merge stops and tells the user. It
// must not upload local data as if a merge had happened.
export async function mergePending() {
  const count = readPending().length;
  const fail = (error) => ({ ok: false, reason: 'merge-failed', count, error });
  return uploadPending(async (dataMod, cb, plan) => {
    if (typeof cb.listBackups !== 'function' || typeof cb.downloadBackup !== 'function') {
      return fail('Cloud backup is not available.');
    }
    let files;
    try { files = await cb.listBackups(); }
    catch (e) { return fail(e && e.message ? e.message : String(e)); }
    if (!Array.isArray(files) || !files.length) return fail('No cloud backup was found.');
    const latest = files.slice().sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')))[0];
    // Read the cloud copy with the same passphrase that the upload will use.
    const pass = (plan && plan.pass) || '';
    let obj;
    try { obj = await cb.downloadBackup(latest.id, pass || undefined); }
    catch (e) { return fail(e && e.message ? e.message : String(e)); }
    if (!obj) return fail('The cloud backup was empty.');
    const v = dataMod.validateBackup(obj);
    if (!v.ok) return fail('The cloud backup is not valid: ' + ((v && v.error) || 'unknown error'));
    try { await dataMod.applyBackup(obj, 'merge'); }
    catch (e) { return fail(e && e.message ? e.message : String(e)); }
    return null; // merge is good, so the upload can go ahead
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { notifyStatus(); });
  window.addEventListener('offline', () => { notifyStatus(); });
}
