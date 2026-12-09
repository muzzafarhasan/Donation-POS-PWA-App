// Offline capture + sync helper.
// Donations are always saved locally first (IndexedDB). When the device is
// offline we record their ids in a pending list; when connectivity returns we
// try to push a cloud backup and clear the list. The app works without a
// network either way.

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

export function clearPending() { writePending([]); notifyPending(); }
export function pendingIds() { return readPending(); }
export function pendingCount() { return readPending().length; }

export async function flush() {
  if (!isOnline()) return { ok: false, reason: 'offline' };
  const ids = readPending();
  if (!ids.length) return { ok: true, count: 0 };
  try {
    const cb = await import('./cloudBackup.js');
    if (typeof cb.isConnected === 'function' && cb.isConnected()) {
      const dataMod = await import('./data.js');
      const backup = await dataMod.exportBackup();
      const pass = cb.getSessionPassphrase ? cb.getSessionPassphrase() : '';
      await cb.uploadBackup(backup, pass || undefined);
      clearPending();
      return { ok: true, count: ids.length };
    }
  } catch (e) { console.error(e); }
  return { ok: false, reason: 'not-connected' };
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { notifyStatus(); flush().catch(() => {}); });
  window.addEventListener('offline', () => { notifyStatus(); });
}
