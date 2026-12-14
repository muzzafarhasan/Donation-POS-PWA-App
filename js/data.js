// Single data module wrapping localForage. Screens never touch localForage directly.

const donationsStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'donations' });
const membersStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'members' });
const settingsStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'settings' });
const auditStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'audit' });
const pledgesStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'pledges' });
const campaignsStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'campaigns' });
const closesStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'closes' });
const shiftsStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'shifts' });
const expensesStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'expenses' });
const inventoryStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'inventory' });
const tombstonesStore = localforage.createInstance({ name: 'DonationPOS', storeName: 'tombstones' });

const DEFAULT_PURPOSES = ['General', 'Prasad', 'Construction', 'Maintenance', 'Festival', 'Other'];
const SCHEMA_VERSION = 3;

const listeners = [];
export function onDataChange(cb) { if (typeof cb === 'function') listeners.push(cb); }
function notify() { listeners.forEach((cb) => { try { cb(); } catch (e) { console.error(e); } }); }

async function safeGet(store, key, fallback) {
  try {
    const v = await store.getItem(key);
    store._lastError = '';
    return v == null ? fallback : v;
  } catch (e) {
    console.error('storage read failed', e);
    store._lastError = e.message || 'unknown';
    return fallback;
  }
}

// ---------- Audit log (tamper-evident hash chain) ----------
async function getAuditRaw() { return await safeGet(auditStore, 'log', []); }
export async function getAuditLog() {
  const list = await getAuditRaw();
  return Array.isArray(list) ? list : [];
}

// Last donations storage read error, if any. Cleared by a successful read.
export function donationsStorageError() { return donationsStore._lastError || ''; }

export async function lastStorageError() {
  const s = await getSettings();
  return s._lastStorageError || null;
}

export async function clearStorageError() {
  const s = await getSettings();
  s._lastStorageError = '';
  await settingsStore.setItem('settings', s);
}
async function lastAuditHash() {
  const list = await getAuditLog();
  return list.length ? list[list.length - 1].hash : 'GENESIS';
}
async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function audit(action, detail = {}) {
  const list = await getAuditLog();
  const prev = list.length ? list[list.length - 1].hash : 'GENESIS';
  const actor = getCurrentUser();
  const entry = {
    id: newId(),
    at: new Date().toISOString(),
    action,
    detail,
    actor: actor ? { name: actor.name, role: actor.role } : null,
    prev,
  };
  entry.hash = await sha256Hex(JSON.stringify({ prev: entry.prev, at: entry.at, action: entry.action, detail: entry.detail, actor: entry.actor }));
  list.push(entry);
  await auditStore.setItem('log', list);
  return entry;
}
export async function verifyAudit() {
  const list = await getAuditLog();
  let prev = 'GENESIS';
  for (const e of list) {
    if (e.prev !== prev) return { ok: false, reason: 'chain broken at ' + e.id };
    // Entries written before actor tracking have no actor property. JSON.stringify
    // drops undefined keys, so their original hash still verifies.
    const h = await sha256Hex(JSON.stringify({ prev: e.prev, at: e.at, action: e.action, detail: e.detail, actor: e.actor === undefined ? undefined : e.actor }));
    if (h !== e.hash) return { ok: false, reason: 'hash mismatch at ' + e.id };
    prev = e.hash;
  }
  return { ok: true, count: list.length };
}

// ---------- Donations ----------
export async function getDonations() {
  const list = await safeGet(donationsStore, 'list', []);
  if (!Array.isArray(list)) return [];
  // If storage failed, the error is stored on the donation (kept visible)
  // Do NOT clear it here - let the UI decide when to clear it
  const hadStorageError = !!(donationsStore._lastError);
  const out = [];
  for (const d of list) {
    if (!d || typeof d !== 'object') continue;
    if (typeof d.id !== 'string' || !d.id) continue;
    if (!Number.isInteger(d.amount)) continue;
    if (typeof d.createdAt !== 'string') continue;
    out.push({
      id: d.id,
      amount: d.amount,
      donorName: typeof d.donorName === 'string' ? d.donorName : '',
      memberId: typeof d.memberId === 'string' ? d.memberId : '',
      purpose: typeof d.purpose === 'string' ? d.purpose : 'General',
      mode: typeof d.mode === 'string' ? (d.mode === 'upi' ? 'easypaisa' : d.mode) : 'cash',
      note: typeof d.note === 'string' ? d.note : '',
      createdAt: d.createdAt,
      campaignId: typeof d.campaignId === 'string' ? d.campaignId : '',
      allocations: Array.isArray(d.allocations) ? d.allocations.map((a) => ({ campaignId: String(a && a.campaignId || ''), amount: Number.isInteger(a && a.amount) ? a.amount : (Math.round((parseFloat((a && a.amount) || 0) || 0) * 100) || 0) })).filter((a) => a.campaignId && a.amount > 0) : [],
      branch: typeof d.branch === 'string' ? d.branch : 'Main',
      photo: typeof d.photo === 'string' ? d.photo : '',
      pledgeId: typeof d.pledgeId === 'string' ? d.pledgeId : '',
      donationType: d.donationType === 'inkind' ? 'inkind' : 'cash',
      item: typeof d.item === 'string' ? d.item : '',
      quantity: Number.isFinite(d.quantity) ? d.quantity : 1,
      chainPrev: typeof d.chainPrev === 'string' ? d.chainPrev : '',
      chainHash: typeof d.chainHash === 'string' ? d.chainHash : '',
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : d.createdAt,
      rev: Number.isInteger(d.rev) ? d.rev : 0,
      receiptNo: Number.isInteger(d.receiptNo) && d.receiptNo > 0 ? d.receiptNo : 0,
      idempotencyKey: typeof d.idempotencyKey === 'string' ? d.idempotencyKey : '',
    });
  }
  // Backfill gap-free receipt numbers for donations saved before numbering
  // existed, in stored order so the sequence stays stable.
  if (out.some((d) => !d.receiptNo)) {
    const rawList = await safeGet(donationsStore, 'list', []);
    if (!Array.isArray(rawList)) return out;
    let seq = Math.max(0, ...out.map((d) => d.receiptNo || 0), await getReceiptSeq());
    let changed = false;
    for (const r of rawList) {
      if (!r || !Number.isInteger(r.receiptNo) || r.receiptNo <= 0) {
        seq += 1;
        r.receiptNo = seq;
        changed = true;
      }
    }
    if (changed) {
      await donationsStore.setItem('list', rawList);
      await setReceiptSeq(seq);
      for (const d of out) {
        if (!d.receiptNo) {
          const r = rawList.find((x) => x && x.id === d.id);
          if (r) d.receiptNo = r.receiptNo;
        }
      }
    }
  }
  const tombstones = await getTombstones();
  if (tombstones.length) {
    const tombById = new Map(tombstones.map((t) => [t.id, t]));
    return out.filter((d) => {
      const t = tombById.get(d.id);
      if (!t) return true;
      // a donation that is strictly newer than the tombstone is still live
      return compareVersion(recordVersion(d), recordVersion(t)) > 0;
    });
  }
  return out;
}

export async function saveDonation(donation, opts = {}) {
  const list = await getDonations();
  // Idempotency: a retried submit with the same client key returns the record
  // that was already written instead of creating a duplicate.
  if (donation && donation.idempotencyKey) {
    const dup = list.find((d) => d.id !== donation.id && d.idempotencyKey === donation.idempotencyKey);
    if (dup) return dup;
  }
  const idx = list.findIndex((d) => d.id === donation.id);
  const isNew = idx < 0;
  requirePermission(isNew ? 'donation.create' : 'donation.edit');
  const existing = idx >= 0 ? list[idx] : null;
  const next = { ...donation };
  // Gap-free receipt numbering: assign the next value once and never reuse it.
  if (isNew && (!Number.isInteger(next.receiptNo) || next.receiptNo <= 0)) {
    let seq = Math.max(0, ...list.map((d) => d.receiptNo || 0), await getReceiptSeq());
    seq += 1;
    next.receiptNo = seq;
    await setReceiptSeq(seq);
  } else if (!isNew && existing && existing.receiptNo && (!Number.isInteger(next.receiptNo) || next.receiptNo <= 0)) {
    // An edit must keep the number that was printed on the receipt.
    next.receiptNo = existing.receiptNo;
  }
  if (!opts.remote) {
    next.updatedAt = new Date().toISOString();
    const tomb = (await getTombstones()).find((t) => t.id === next.id);
    next.rev = Math.max(existing && existing.rev || 0, tomb && tomb.rev || 0, next.rev || 0) + 1;
  } else {
    next.updatedAt = next.updatedAt || new Date().toISOString();
    next.rev = Number.isInteger(next.rev) ? next.rev : 0;
  }
  // tamper-evident chain: link to previous donation hash
  if (idx >= 0) list[idx] = next; else list.push(next);
  await recomputeDonationChain(list);
  try { await donationsStore.setItem('list', list); } catch (e) { console.error(e); throw e; }
  await removeTombstone(next.id);
  await audit(isNew ? 'donation.created' : 'donation.updated', { id: next.id, receiptNo: next.receiptNo || 0, amount: next.amount, donor: next.donorName, mode: next.mode, rev: next.rev });
  notify();
  return next;
}

export async function verifyDonations() {
  const list = await getDonations();
  let prev = 'GENESIS_DONATIONS';
  for (const d of list) {
    if ((d.chainPrev || '') !== prev) return { ok: false, reason: 'chain broken at ' + d.id };
    const h = await sha256Hex(JSON.stringify({ prev: d.chainPrev || '', id: d.id, amount: d.amount, donor: d.donorName, purpose: d.purpose, mode: d.mode, createdAt: d.createdAt, campaignId: d.campaignId || '', donationType: d.donationType || 'cash', item: d.item || '' }));
    if (h !== d.chainHash) return { ok: false, reason: 'hash mismatch at ' + d.id };
    prev = d.chainHash || '';
  }
  return { ok: true, count: list.length };
}

async function recomputeDonationChain(list) {
  let prev = 'GENESIS_DONATIONS';
  for (const d of list) {
    d.chainPrev = prev;
    d.chainHash = await sha256Hex(JSON.stringify({ prev, id: d.id, amount: d.amount, donor: d.donorName, purpose: d.purpose, mode: d.mode, createdAt: d.createdAt, campaignId: d.campaignId || '', donationType: d.donationType || 'cash', item: d.item || '' }));
    prev = d.chainHash;
  }
  return list;
}

export async function deleteDonation(id) {
  requirePermission('donation.delete');
  const list = await getDonations();
  const removed = list.find((d) => d.id === id);
  const next = list.filter((d) => d.id !== id);
  const priorTomb = (await getTombstones()).find((t) => t.id === id);
  const rev = Math.max(removed && removed.rev || 0, priorTomb && priorTomb.rev || 0) + 1;
  await donationsStore.setItem('list', await recomputeDonationChain(next));
  await addTombstone(id, null, rev);
  await audit('donation.deleted', { id, amount: removed ? removed.amount : null, donor: removed ? removed.donorName : null, rev });
  notify();
  try { const s = await import('./sync.js'); if (typeof s.removePending === 'function') s.removePending(id); } catch (e) {}
}

// ---------- CRDT-style tombstones / conflict resolution ----------
export async function getTombstones() {
  const list = await safeGet(tombstonesStore, 'list', []);
  return Array.isArray(list) ? list : [];
}
async function addTombstone(id, at, rev) {
  const list = await getTombstones();
  const idx = list.findIndex((t) => t.id === id);
  const deletedAt = at || new Date().toISOString();
  const tomb = { id, deletedAt, updatedAt: deletedAt, rev: Number.isInteger(rev) ? rev : 1 };
  if (idx >= 0) list[idx] = tomb; else list.push(tomb);
  await tombstonesStore.setItem('list', list);
}

function recordVersion(x) {
  return {
    rev: Number.isInteger(x && x.rev) ? x.rev : 0,
    at: Date.parse((x && (x.updatedAt || x.deletedAt || x.createdAt)) || 0) || 0,
  };
}

function compareVersion(a, b) {
  if (a.rev !== b.rev) return a.rev - b.rev;
  if (a.at !== b.at) return a.at - b.at;
  return 0;
}
async function removeTombstone(id) {
  const list = await getTombstones();
  const next = list.filter((t) => t.id !== id);
  if (next.length !== list.length) await tombstonesStore.setItem('list', next);
}

// Last-writer-wins merge across donations and tombstones. A record's revision
// (then timestamp) decides the winner, so an older tombstone cannot hide a
// newer edit and a stale donation cannot resurrect a newer delete.
export function resolveCrdtMerge(current, incoming, tombstones) {
  const byId = new Map();
  for (const d of current || []) byId.set(d.id, d);
  for (const d of incoming || []) {
    const c = byId.get(d.id);
    if (!c) { byId.set(d.id, d); continue; }
    const cmp = compareVersion(recordVersion(d), recordVersion(c));
    if (cmp > 0 || (cmp === 0 && String(d.id) > String(c.id))) byId.set(d.id, d);
  }
  const tombById = new Map();
  for (const t of tombstones || []) {
    const cur = tombById.get(t.id);
    if (!cur || compareVersion(recordVersion(t), recordVersion(cur)) > 0) tombById.set(t.id, t);
  }
  const survivingTombs = [];
  for (const [id, tomb] of tombById) {
    const donation = byId.get(id);
    if (!donation) { survivingTombs.push(tomb); continue; }
    const cmp = compareVersion(recordVersion(tomb), recordVersion(donation));
    if (cmp >= 0) {
      // delete wins on newer revision, or exactly tied (deletion is conservative)
      byId.delete(id);
      survivingTombs.push(tomb);
    }
    // donation newer: drop the tombstone so a later merge cannot re-delete it
  }
  return { donations: Array.from(byId.values()), tombstones: survivingTombs };
}

export function mergeDonationSets(current, incoming, tombstones) {
  return resolveCrdtMerge(current, incoming, tombstones).donations;
}

// Two devices can issue the same receipt number while offline. Keep the number
// on the earlier record and give each conflicting later record a fresh number
// above the highest one in use, so numbers stay unique after a merge. Every
// device orders records the same way (createdAt, then id), so all devices reach
// the same result. Gaps left by deleted receipts are kept, because a receipt
// number is never reused after a delete.
async function renumberDuplicateReceipts(list) {
  const ordered = [...list].sort((a, b) => {
    const at = Date.parse(a.createdAt || 0) || 0;
    const bt = Date.parse(b.createdAt || 0) || 0;
    if (at !== bt) return at - bt;
    if (String(a.id) === String(b.id)) return 0;
    return String(a.id) < String(b.id) ? -1 : 1;
  });
  const used = new Set();
  let max = Math.max(0, ...list.map((d) => d.receiptNo || 0), await getReceiptSeq());
  let renumbered = 0;
  for (const d of ordered) {
    const n = Number.isInteger(d.receiptNo) && d.receiptNo > 0 ? d.receiptNo : 0;
    if (n && !used.has(n)) { used.add(n); continue; }
    max += 1;
    d.receiptNo = max;
    used.add(max);
    renumbered += 1;
  }
  if (renumbered) await setReceiptSeq(max);
  return renumbered;
}

export async function mergeRemoteDonations(incoming, tombstones) {
  const current = await getDonations();
  const localTombs = await getTombstones();
  const allTombs = mergeTombstones(localTombs, Array.isArray(tombstones) ? tombstones : []);
  const resolved = resolveCrdtMerge(current, incoming || [], allTombs);
  const renumbered = await renumberDuplicateReceipts(resolved.donations);
  await donationsStore.setItem('list', await recomputeDonationChain(resolved.donations));
  await tombstonesStore.setItem('list', resolved.tombstones);
  await audit('donations.merged', { incoming: (incoming || []).length, tombstones: resolved.tombstones.length, renumbered });
  notify();
  return resolved.donations.length;
}

function mergeTombstones(a, b) {
  const m = new Map();
  for (const t of a) m.set(t.id, t);
  for (const t of b) {
    const cur = m.get(t.id);
    if (!cur || compareVersion(recordVersion(t), recordVersion(cur)) > 0) m.set(t.id, t);
  }
  return Array.from(m.values());
}

export async function clearAll() {
  requirePermission('data.clear');
  await donationsStore.setItem('list', []);
  await tombstonesStore.setItem('list', []);
  await campaignsStore.setItem('list', []);
  await pledgesStore.setItem('list', []);
  await closesStore.setItem('list', []);
  await shiftsStore.setItem('list', []);
  const s = await getSettings();
  await settingsStore.setItem('settings', { ...s, openingFloat: 0, lastBackupAt: null });
  await audit('data.cleared', {});
  notify();
}

// ---------- Settings ----------
export async function getSettings() {
  const raw = await safeGet(settingsStore, 'settings', null);
  const base = raw && typeof raw === 'object' ? raw : {};
  // Migrate any legacy plaintext cloud passphrase into this tab session and
  // remove it from persisted settings.
  if (typeof base.cloudBackupPassphrase === 'string' && base.cloudBackupPassphrase) {
    try { sessionStorage.setItem('dp_cloud_pass_session', base.cloudBackupPassphrase); } catch (e) {}
    const cleaned = { ...base };
    delete cleaned.cloudBackupPassphrase;
    try { await settingsStore.setItem('settings', cleaned); } catch (e) {}
  }
  const s = {
    theme: base.theme === 'light' || base.theme === 'dark' ? base.theme : null,
    purposes: Array.isArray(base.purposes) && base.purposes.length ? base.purposes : DEFAULT_PURPOSES.slice(),
    openingFloat: Number.isInteger(base.openingFloat) ? base.openingFloat : 0,
    orgName: typeof base.orgName === 'string' ? base.orgName : '',
    orgAddress: typeof base.orgAddress === 'string' ? base.orgAddress : '',
    pin: await migratePin(base.pin),
    roles: Array.isArray(base.roles) ? base.roles : [],
    activeRole: typeof base.activeRole === 'string' ? base.activeRole : 'admin',
    orgRegNo: typeof base.orgRegNo === 'string' ? base.orgRegNo : '',
    taxExemptionNo: typeof base.taxExemptionNo === 'string' ? base.taxExemptionNo : '',
    branches: Array.isArray(base.branches) && base.branches.length ? base.branches : ['Main'],
    receiptFooter: typeof base.receiptFooter === 'string' ? base.receiptFooter : '',
    receiptLogo: typeof base.receiptLogo === 'string' ? base.receiptLogo : '',
    campaignsEnabled: base.campaignsEnabled !== false,
    kioskMode: !!base.kioskMode,
    lang: base.lang === 'ur' ? 'ur' : 'en',
    lastBackupAt: typeof base.lastBackupAt === 'string' ? base.lastBackupAt : null,
    gdriveClientId: typeof base.gdriveClientId === 'string' ? base.gdriveClientId : '',
    cloudAutoBackup: base.cloudAutoBackup !== false,
    cloudEncrypt: !!base.cloudEncrypt,
    cloudKeyMode: base.cloudKeyMode === 'device' ? 'device' : '',
    cloudKeyEnvelope: base.cloudKeyEnvelope && typeof base.cloudKeyEnvelope === 'object' ? base.cloudKeyEnvelope : null,
    cloudBackupRetention: Number.isInteger(base.cloudBackupRetention) ? base.cloudBackupRetention : 5,
    autoLockMinutes: Number.isInteger(base.autoLockMinutes) ? base.autoLockMinutes : 5,
    bioRecoveryHash: typeof base.bioRecoveryHash === 'string' ? base.bioRecoveryHash : '',
    pledgeReminders: base.pledgeReminders !== false,
    lastCloudBackupAt: typeof base.lastCloudBackupAt === 'string' ? base.lastCloudBackupAt : null,
    schemaVersion: SCHEMA_VERSION,
    backupScheduleDays: Number.isInteger(base.backupScheduleDays) ? base.backupScheduleDays : 7,
    receiptSeq: Number.isInteger(base.receiptSeq) ? base.receiptSeq : 0,
  };
  if (!raw || base.schemaVersion !== SCHEMA_VERSION || base.pin !== s.pin) {
    try { await settingsStore.setItem('settings', s); } catch (e) { console.error(e); }
  }
  return s;
}

export async function updateSettings(patch) {
  const s = await getSettings();
  const next = { ...s, ...(patch || {}) };
  if (!Array.isArray(next.purposes) || !next.purposes.length) next.purposes = DEFAULT_PURPOSES.slice();
  if (!Number.isInteger(next.openingFloat)) next.openingFloat = 0;
  if (next.pin != null) {
    if (next.pin === '') {
    } else if (/^\d{4,8}$/.test(next.pin)) {
      next.pin = await hashPin(next.pin);
    } else if (!/^[0-9a-f]{64}$/.test(next.pin)) {
      next.pin = s.pin;
    }
  }
  if (typeof next.orgName !== 'string') next.orgName = s.orgName;
  if (typeof next.orgAddress !== 'string') next.orgAddress = s.orgAddress;
  if (typeof next.receiptLogo !== 'string') next.receiptLogo = s.receiptLogo;
  if (typeof next.bioRecoveryHash !== 'string') next.bioRecoveryHash = s.bioRecoveryHash;
  if (next.lang !== 'ur' && next.lang !== 'en') next.lang = s.lang || 'en';
  next.schemaVersion = SCHEMA_VERSION;
  await settingsStore.setItem('settings', next);
  await audit('settings.updated', { keys: Object.keys(patch || {}) });
  notify();
  return next;
}

export async function hashPin(pin) {
  if (!pin) return '';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(pin)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function migratePin(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  if (/^[0-9a-f]{64}$/.test(raw)) return raw;
  if (/^\d{4,8}$/.test(raw)) return await hashPin(raw);
  return '';
}

export function newId() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'd_' + Date.now() + '_' + Math.random().toString(36).slice(2);
}

// ---------- Session, permissions and receipt numbering ----------
const SESSION_USER_KEY = 'dp_user';
const ROLE_PERMISSIONS = {
  admin: ['donation.create', 'donation.edit', 'donation.delete', 'donation.refund', 'receipt.reprint', 'settings.access', 'roles.manage', 'data.clear', 'backup.manage', 'till.approve', 'reports.view'],
  manager: ['donation.create', 'donation.edit', 'donation.refund', 'receipt.reprint', 'till.approve', 'reports.view'],
  cashier: ['donation.create', 'receipt.reprint'],
};

export function getCurrentUser() {
  try {
    const raw = sessionStorage.getItem(SESSION_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

export function setCurrentUser(user) {
  try { sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user || {})); } catch (e) {}
}

export function clearCurrentUser() {
  try { sessionStorage.removeItem(SESSION_USER_KEY); } catch (e) {}
}

// The role list for pickers. It comes from the permission map above, so a new
// role with permissions is selectable and the two lists cannot drift apart.
export function getRoleNames() {
  return Object.keys(ROLE_PERMISSIONS);
}

export function roleHasPermission(role, action) {
  if (role === 'admin') return true;
  return (ROLE_PERMISSIONS[role] || []).includes(action);
}

export function can(action) {
  const user = getCurrentUser();
  const role = (user && user.role) || 'admin';
  return roleHasPermission(role, action);
}

export function requirePermission(action) {
  if (!can(action)) throw new Error('Permission denied: ' + action);
}

// A PIN can be the owner PIN or any per-user role PIN. The returned user is
// stored in sessionStorage and attached to every audit entry.
export async function authenticatePin(pin) {
  const value = String(pin || '').trim();
  if (!value) return null;
  const s = await getSettings();
  const hashed = await hashPin(value);
  if (s.pin && s.pin === hashed) return { name: 'Owner', role: 'admin' };
  const roles = await getRoles();
  for (const r of roles) {
    if (r && r.pin && r.pin === hashed) return { name: r.name || 'Staff', role: r.role || 'cashier' };
  }
  return null;
}

async function getReceiptSeq() {
  const raw = await safeGet(settingsStore, 'settings', {});
  return raw && Number.isInteger(raw.receiptSeq) ? raw.receiptSeq : 0;
}
async function setReceiptSeq(seq) {
  const raw = await safeGet(settingsStore, 'settings', {});
  const next = raw && typeof raw === 'object' ? raw : {};
  next.receiptSeq = Number.isInteger(seq) ? seq : 0;
  await settingsStore.setItem('settings', next);
}

export function formatReceiptNo(n) {
  if (!Number.isInteger(n) || n <= 0) return '';
  return 'R-' + String(n).padStart(6, '0');
}

// Checks the receipt numbers for a duplicate, a gap, or a missing number. A
// receipt book must have one number per donation and no repeat.
export function checkReceiptNumbers(donations) {
  const list = Array.isArray(donations) ? donations : [];
  const seen = new Set();
  const duplicates = [];
  let numbered = 0;
  for (const d of list) {
    const n = d && d.receiptNo;
    if (!Number.isInteger(n) || n <= 0) continue;
    numbered += 1;
    if (seen.has(n)) { if (!duplicates.includes(n)) duplicates.push(n); }
    else seen.add(n);
  }
  const max = seen.size ? Math.max(...seen) : 0;
  const gaps = [];
  for (let n = 1; n <= max; n++) if (!seen.has(n)) gaps.push(n);
  const missing = list.length - numbered;
  duplicates.sort((a, b) => a - b);
  return {
    ok: duplicates.length === 0 && gaps.length === 0 && missing === 0,
    count: numbered,
    max,
    duplicates,
    gaps,
    missing,
  };
}

// ---------- Roles ----------
export async function getRoles() {
  const s = await getSettings();
  return Array.isArray(s.roles) ? s.roles : [];
}
export async function saveRole(role) {
  requirePermission('roles.manage');
  const s = await getSettings();
  const roles = (s.roles || []).slice();
  const idx = roles.findIndex((r) => r.name === role.name);
  const hashed = { ...role, pin: await hashPin(role.pin) };
  if (idx >= 0) roles[idx] = hashed; else roles.push(hashed);
  await updateSettings({ roles });
  await audit('role.saved', { name: role.name, role: role.role });
}
export async function deleteRole(name) {
  requirePermission('roles.manage');
  const s = await getSettings();
  await updateSettings({ roles: (s.roles || []).filter((r) => r.name !== name) });
  await audit('role.deleted', { name });
}
export async function verifyRolePin(name, pin) {
  const roles = await getRoles();
  const r = roles.find((x) => x.name === name);
  if (!r) return false;
  return r.pin === (await hashPin(pin));
}

// ---------- Campaigns ----------
export async function getCampaigns() {
  const list = await safeGet(campaignsStore, 'list', []);
  return Array.isArray(list) ? list : [];
}
export async function saveCampaign(c) {
  const list = await getCampaigns();
  const idx = list.findIndex((x) => x.id === c.id);
  if (idx >= 0) list[idx] = c; else list.push(c);
  await campaignsStore.setItem('list', list);
  await audit('campaign.saved', { id: c.id, name: c.name });
  notify();
}
export async function deleteCampaign(id) {
  const list = await getCampaigns();
  await campaignsStore.setItem('list', list.filter((c) => c.id !== id));
  await audit('campaign.deleted', { id });
  notify();
}

// ---------- Pledges (recurring) ----------
export async function getPledges() {
  const list = await safeGet(pledgesStore, 'list', []);
  return Array.isArray(list) ? list : [];
}
export async function savePledge(p) {
  const list = await getPledges();
  const idx = list.findIndex((x) => x.id === p.id);
  if (idx >= 0) list[idx] = p; else list.push(p);
  await pledgesStore.setItem('list', list);
  await audit('pledge.saved', { id: p.id, donor: p.donorName, amount: p.amount });
  notify();
}
export async function deletePledge(id) {
  const list = await getPledges();
  await pledgesStore.setItem('list', list.filter((p) => p.id !== id));
  await audit('pledge.deleted', { id });
  notify();
}
export function duePledges(pledges) {
  const today = new Date().toISOString().slice(0, 10);
  return (pledges || []).filter((p) => p.active !== false && (!p.nextDue || p.nextDue <= today));
}

// ---------- End-of-day closes ----------
export async function getCloses() {
  const list = await safeGet(closesStore, 'list', []);
  return Array.isArray(list) ? list : [];
}
export async function saveClose(c) {
  const list = await getCloses();
  list.push(c);
  await closesStore.setItem('list', list);
  await audit('day.closed', { date: c.date, variance: c.variance });
  notify();
}

// ---------- Backup ----------
export async function exportBackup() {
  const donations = await getDonations();
  const settings = await getSettings();
  const backup = {
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    donations,
    members: await getMembers(),
    settings: {
      theme: settings.theme,
      purposes: settings.purposes,
      openingFloat: settings.openingFloat,
      orgName: settings.orgName,
      orgAddress: settings.orgAddress,
      orgRegNo: settings.orgRegNo,
      taxExemptionNo: settings.taxExemptionNo,
      campaignsEnabled: settings.campaignsEnabled,
      kioskMode: settings.kioskMode,
      lang: settings.lang,
      receiptFooter: settings.receiptFooter,
      receiptLogo: settings.receiptLogo,
    },
    campaigns: await getCampaigns(),
    pledges: await getPledges(),
    tombstones: await getTombstones(),
  };
  await updateSettings({ lastBackupAt: backup.exportedAt });
  return backup;
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'Not an object' };
  if (!Array.isArray(obj.donations)) return { ok: false, error: 'donations must be an array' };
  if (obj.members != null && !Array.isArray(obj.members)) return { ok: false, error: 'members must be an array' };
  for (const d of obj.donations) {
    if (!d || typeof d !== 'object') return { ok: false, error: 'invalid donation record' };
    if (typeof d.id !== 'string' || !d.id) return { ok: false, error: 'donation missing id' };
    if (!Number.isInteger(d.amount)) return { ok: false, error: 'amount must be integer paise' };
    if (typeof d.createdAt !== 'string') return { ok: false, error: 'missing createdAt' };
    if (typeof d.purpose !== 'string') return { ok: false, error: 'missing purpose' };
    if (typeof d.mode !== 'string') return { ok: false, error: 'missing mode' };
  }
  if (obj.settings && typeof obj.settings !== 'object') return { ok: false, error: 'invalid settings' };
  return { ok: true };
}

export async function applyBackup(obj, mode = 'replace') {
  requirePermission('backup.manage');
  const v = validateBackup(obj);
  if (!v.ok) throw new Error(v.error);
  if (mode === 'merge') {
    await mergeRemoteDonations(obj.donations, Array.isArray(obj.tombstones) ? obj.tombstones : []);
  } else {
    await donationsStore.setItem('list', obj.donations.slice());
    await tombstonesStore.setItem('list', Array.isArray(obj.tombstones) ? obj.tombstones : []);
  }
  if (obj.settings) {
    const s = await getSettings();
    await updateSettings({
      theme: obj.settings.theme != null ? obj.settings.theme : s.theme,
      purposes: Array.isArray(obj.settings.purposes) && obj.settings.purposes.length ? obj.settings.purposes : s.purposes,
      openingFloat: Number.isInteger(obj.settings.openingFloat) ? obj.settings.openingFloat : s.openingFloat,
      orgName: typeof obj.settings.orgName === 'string' ? obj.settings.orgName : s.orgName,
      orgAddress: typeof obj.settings.orgAddress === 'string' ? obj.settings.orgAddress : s.orgAddress,
      orgRegNo: typeof obj.settings.orgRegNo === 'string' ? obj.settings.orgRegNo : s.orgRegNo,
      taxExemptionNo: typeof obj.settings.taxExemptionNo === 'string' ? obj.settings.taxExemptionNo : s.taxExemptionNo,
      receiptFooter: typeof obj.settings.receiptFooter === 'string' ? obj.settings.receiptFooter : s.receiptFooter,
      receiptLogo: typeof obj.settings.receiptLogo === 'string' ? obj.settings.receiptLogo : s.receiptLogo,
    });
  }
  if (Array.isArray(obj.campaigns)) {
    await campaignsStore.setItem('list', mode === 'merge' ? mergeById(await getCampaigns(), obj.campaigns) : obj.campaigns.slice());
  }
  if (Array.isArray(obj.pledges)) {
    await pledgesStore.setItem('list', mode === 'merge' ? mergeById(await getPledges(), obj.pledges) : obj.pledges.slice());
  }
  if (Array.isArray(obj.members)) {
    if (mode === 'merge') {
      const merged = mergeById(await getMembers(), obj.members);
      // ensure Walk-in default exists
      if (!merged.some((m) => m.id === WALKIN_MEMBER_ID)) merged.unshift({ id: WALKIN_MEMBER_ID, name: 'Walk-in', contactNo: '', idCardNo: '', createdAt: new Date().toISOString() });
      await membersStore.setItem('list', merged);
    } else {
      await membersStore.setItem('list', obj.members.slice());
      await getMembers(); // ensure Walk-in
    }
  }
  await updateSettings({ lastBackupAt: new Date().toISOString() });
  await audit('backup.applied', { mode, donations: obj.donations.length });
  notify();
}

function mergeById(current, incoming) {
  const byId = new Map(current.map((x) => [x.id, x]));
  for (const x of incoming) byId.set(x.id, x);
  return Array.from(byId.values());
}

// ---------- Encryption ----------
function toB64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function fromB64(s) { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

export async function encryptBackup(obj, passphrase) {
  if (!passphrase) throw new Error('passphrase required');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, keyMat, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { encrypted: true, salt: toB64(salt), iv: toB64(iv), data: toB64(ct) };
}

export async function decryptBackup(payload, passphrase) {
  if (!payload || !payload.encrypted) return payload;
  if (!passphrase) throw new Error('passphrase required');
  const salt = fromB64(payload.salt);
  const iv = fromB64(payload.iv);
  const ct = fromB64(payload.data);
  const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, keyMat, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return JSON.parse(new TextDecoder().decode(pt));
}

// ---------- Members ----------
const WALKIN_MEMBER_ID = 'walkin';
export async function getMembers() {
  const list = await safeGet(membersStore, 'list', []);
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    if (typeof m.id !== 'string' || !m.id) continue;
    out.push({
      id: m.id,
      name: typeof m.name === 'string' ? m.name : '',
      contactNo: typeof m.contactNo === 'string' ? m.contactNo : '',
      idCardNo: typeof m.idCardNo === 'string' ? m.idCardNo : '',
      createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
    });
  }
  // ensure Walk-in default member exists
  if (!out.some((m) => m.id === WALKIN_MEMBER_ID)) {
    const walkin = { id: WALKIN_MEMBER_ID, name: 'Walk-in', contactNo: '', idCardNo: '', createdAt: new Date().toISOString() };
    out.unshift(walkin);
    await membersStore.setItem('list', out);
  }
  return out;
}

export async function getMember(id) {
  const list = await getMembers();
  return list.find((m) => m.id === id) || null;
}

export async function saveMember(member) {
  const list = await getMembers();
  const isNew = !member.id || !list.some((m) => m.id === member.id);
  const id = member.id || newId();
  // uniqueness: contact no and id card no
  const contact = (member.contactNo || '').trim();
  const idcard = (member.idCardNo || '').trim();
  if (contact) {
    const dup = list.find((m) => m.id !== id && (m.contactNo || '').trim() === contact);
    if (dup) throw new Error('Contact number already registered.');
  }
  if (idcard) {
    const dup = list.find((m) => m.id !== id && (m.idCardNo || '').trim() === idcard);
    if (dup) throw new Error('ID card number already registered.');
  }
  const next = {
    id,
    name: (member.name || '').trim() || 'Unnamed',
    contactNo: contact,
    idCardNo: idcard,
    createdAt: member.createdAt || new Date().toISOString(),
  };
  const idx = list.findIndex((m) => m.id === id);
  if (idx >= 0) list[idx] = next; else list.push(next);
  await membersStore.setItem('list', list);
  return next;
}

export async function deleteMember(id) {
  if (id === WALKIN_MEMBER_ID) return false;
  const list = await getMembers();
  const filtered = list.filter((m) => m.id !== id);
  if (filtered.length === list.length) return false;
  // reassign any donations belonging to the deleted member to Walk-in
  const donations = await getDonations();
  let changed = 0;
  for (const d of donations) {
    if (d.memberId === id) { d.memberId = WALKIN_MEMBER_ID; d.donorName = 'Walk-in'; changed++; }
  }
  if (changed) {
    await donationsStore.setItem('list', await recomputeDonationChain(donations));
    await audit('member.deleted.reassigned', { id, count: changed });
  }
  await membersStore.setItem('list', filtered);
  return true;
}

export const WALKIN_MEMBER = WALKIN_MEMBER_ID;

export async function mergeMembers(keepId, mergeId) {
  if (!keepId || !mergeId || keepId === mergeId) return 0;
  if (mergeId === WALKIN_MEMBER_ID) return 0;
  const members = await getMembers();
  const keep = members.find((m) => m.id === keepId);
  const merge = members.find((m) => m.id === mergeId);
  if (!keep || !merge) return 0;
  const donations = await getDonations();
  let changed = 0;
  for (const d of donations) {
    if (d.memberId === mergeId) {
      d.memberId = keepId;
      d.donorName = keep.name || d.donorName;
      changed++;
    }
  }
  if (changed) {
    await donationsStore.setItem('list', await recomputeDonationChain(donations));
  }
  // remove merged member
  await membersStore.setItem('list', members.filter((m) => m.id !== mergeId));
  await audit('member.merged', { keep: keepId, merged: mergeId, count: changed });
  notify();
  return changed;
}

export function getMembersMap(members) {
  const map = new Map();
  for (const m of (members || [])) map.set(m.id, m);
  return map;
}

export function resolveDonationMember(membersOrMap, donation) {
  const map = membersOrMap instanceof Map ? membersOrMap : getMembersMap(membersOrMap);
  const d = donation || {};
  if (d.memberId) {
    const m = map.get(d.memberId);
    if (m) return m;
    return { id: WALKIN_MEMBER_ID, name: 'Walk-in', contactNo: '', idCardNo: '' };
  }
  // legacy: try to find a member by name
  const name = (d.donorName || '').trim().toLowerCase();
  if (name) {
    for (const m of map.values()) {
      if ((m.name || '').trim().toLowerCase() === name) return m;
    }
  }
  return { id: d.memberId || '', name: d.donorName || 'Walk-in', contactNo: '', idCardNo: '' };
}

// ---------- Aggregates ----------
export function aggregateDonors(donations, query = '') {
  const map = new Map();
  const q = (query || '').trim().toLowerCase();
  for (const d of donations) {
    const name = (d.donorName || '').trim();
    if (q && !name.toLowerCase().includes(q) && !(d.purpose || '').toLowerCase().includes(q) && !(d.campaignId || '').toLowerCase().includes(q)) continue;
    const key = (d.memberId ? 'm:' + d.memberId : (name.toLowerCase() || '__anon__'));
    if (!map.has(key)) map.set(key, { name: name || 'Anonymous', key, memberId: d.memberId || '', total: 0, count: 0, donations: [] });
    const agg = map.get(key);
    agg.total += d.amount;
    agg.count += 1;
    agg.donations.push(d);
    if (name && agg.name === 'Anonymous') agg.name = name;
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

export function totalsByMode(donations) {
  const out = { cash: 0, easypaisa: 0, cheque: 0 };
  for (const d of donations) {
    if (out[d.mode] != null) out[d.mode] += d.amount; else out[d.mode] = (out[d.mode] || 0) + d.amount;
  }
  return out;
}

export function isBackupStale(settings) {
  if (!settings || !settings.lastBackupAt) return true;
  const t = Date.parse(settings.lastBackupAt);
  if (Number.isNaN(t)) return true;
  const days = (settings && settings.backupScheduleDays) || 7;
  return Date.now() - t > days * 24 * 60 * 60 * 1000;
}

// ---------- Anomaly detection ----------
export function detectAnomalies(donation, recent) {
  const flags = [];
  const amt = donation.amount;
  if (amt >= 10000000) flags.push('Large amount (>= 100,000)');
  const sameRecent = (recent || []).filter((d) => d.id !== donation.id && d.donorName === donation.donorName && d.amount === amt);
  if (sameRecent.length > 0) flags.push('Duplicate amount by same donor recently');
  const last5min = (recent || []).filter((d) => d.id !== donation.id && Math.abs(new Date(d.createdAt) - new Date(donation.createdAt)) < 5 * 60 * 1000);
  if (last5min.length >= 3) flags.push('Rapid successive donations');
  return flags;
}

// ---------- Donor dedup ----------
export function donorSimilarity(a, b) {
  const na = (a || '').trim().toLowerCase();
  const nb = (b || '').trim().toLowerCase();
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  // simple token overlap
  const ta = new Set(na.split(/\s+/));
  const tb = new Set(nb.split(/\s+/));
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / Math.max(ta.size, tb.size);
}
// Phone numbers are compared by their digits, so `0300-1111111` and
// `03001111111` count as the same number. A leading 92 is read as a leading 0.
function normalizePhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.replace(/^92(?=\d{10}$)/, '0');
}

// Possible duplicate members: the same phone number, the same ID card number,
// or a very similar name. Exact duplicates of a phone or ID number cannot be
// saved, so these come from older data or from a typed format difference.
// The record with more donations is kept.
export function findDuplicateMembers(members, donations = []) {
  const list = (Array.isArray(members) ? members : []).filter((m) => m && m.id && m.id !== WALKIN_MEMBER_ID);
  const counts = new Map();
  for (const d of (Array.isArray(donations) ? donations : [])) {
    if (d && d.memberId) counts.set(d.memberId, (counts.get(d.memberId) || 0) + 1);
  }
  const pairs = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      let score = 0;
      let reason = '';
      const pa = normalizePhone(a.contactNo);
      const pb = normalizePhone(b.contactNo);
      const ia = String(a.idCardNo || '').trim().toLowerCase();
      const ib = String(b.idCardNo || '').trim().toLowerCase();
      if (pa && pa === pb) { score = 1; reason = 'Same phone number'; }
      else if (ia && ia === ib) { score = 1; reason = 'Same ID card number'; }
      else {
        const s = donorSimilarity(a.name, b.name);
        if (s >= 0.6) { score = s; reason = 'Similar name'; }
      }
      if (!score) continue;
      let keep = a;
      let drop = b;
      if ((counts.get(b.id) || 0) > (counts.get(a.id) || 0)) { keep = b; drop = a; }
      pairs.push({ keep, drop, score, reason });
    }
  }
  return pairs.sort((x, y) => y.score - x.score);
}

export async function mergeDonors(keepName, mergeName) {
  const donations = await getDonations();
  let changed = 0;
  for (const d of donations) {
    if ((d.donorName || '').trim().toLowerCase() === (mergeName || '').trim().toLowerCase()) {
      d.donorName = keepName;
      await saveDonation(d);
      changed++;
    }
  }
  await audit('donor.merged', { keep: keepName, merged: mergeName, count: changed });
  return changed;
}

// ---------- Denominations ----------
// Supported cash values in paise: Rs 1, 2, 5, 10, 20, 50, 100, 500, 1000, 5000.
export const DENOMS = [100, 200, 500, 1000, 2000, 5000, 10000, 50000, 100000, 500000];
export function denomTotal(counts) {
  let t = 0;
  for (const d of DENOMS) t += d * (counts[d] || 0);
  return t;
}

// ---------- CSV import ----------
export function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const header = splitCSVLine(lines[0]).map((h) => h.trim().toLowerCase());
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCSVLine(lines[i]);
    const row = {};
    header.forEach((h, idx) => { row[h] = cols[idx] != null ? cols[idx] : ''; });
    out.push(row);
  }
  return out;
}
function splitCSVLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}
export async function importDonationsFromRows(rows) {
  const list = await getDonations();
  const byId = new Map(list.map((d) => [d.id, d]));
  let added = 0, updated = 0;
  for (const r of rows) {
    const id = r.id && r.id.trim() ? r.id.trim() : newId();
    const amount = Number.isInteger(Number(r.amount_paise)) ? Number(r.amount_paise) : (r.amount ? Math.round(parseFloat(r.amount) * 100) : null);
    if (!Number.isInteger(amount) || amount < 0) continue;
    const d = {
      id,
      amount,
      donorName: r.donor || r.donorname || r.donor_name || '',
      purpose: r.purpose || 'General',
      mode: (r.mode || 'cash').toLowerCase(),
      note: r.note || '',
      createdAt: r.date ? new Date(r.date).toISOString() : new Date().toISOString(),
      campaignId: r.campaign || r.campaignid || '',
      photo: '',
      pledgeId: '',
    };
    if (byId.has(id)) { byId.set(id, d); updated++; } else { byId.set(id, d); added++; }
  }
  await donationsStore.setItem('list', Array.from(byId.values()));
  await audit('import.csv', { added, updated });
  notify();
  return { added, updated };
}

// ---------- Statement reconciliation ----------
export function reconcileSettlements(rows, donations) {
  const remaining = (donations || []).slice();
  const matched = [];
  const unmatchedSettlements = [];
  for (const r of rows || []) {
    const amt = Number.isInteger(Number(r.amount_paise)) ? Number(r.amount_paise) : (r.amount ? Math.round(parseFloat(r.amount) * 100) : null);
    const date = r.date ? String(r.date).slice(0, 10) : '';
    const idx = remaining.findIndex((d) => {
      if (!Number.isInteger(amt) || d.amount !== amt) return false;
      if (!date) return true;
      const dd = (d.createdAt || '').slice(0, 10);
      return Math.abs(new Date(dd) - new Date(date)) <= 3 * 24 * 60 * 60 * 1000;
    });
    if (idx >= 0) { matched.push({ donation: remaining[idx], settlement: r }); remaining.splice(idx, 1); }
    else unmatchedSettlements.push(r);
  }
  return { matched, unmatchedSettlements, unmatchedDonations: remaining };
}

// ---------- Shifts ----------
const shiftsKey = 'list';
export async function getShifts() {
  const list = await safeGet(shiftsStore, shiftsKey, []);
  return Array.isArray(list) ? list : [];
}
export async function startShift(cashier) {
  const list = await getShifts();
  const s = { id: newId(), cashier: cashier || 'cashier', startedAt: new Date().toISOString(), endedAt: null, counted: null, variance: null };
  list.push(s);
  await shiftsStore.setItem(shiftsKey, list);
  await audit('shift.started', { id: s.id, cashier: s.cashier });
  notify();
  return s;
}
export async function endShift(id, counted) {
  const list = await getShifts();
  const idx = list.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  const donations = await getDonations();
  const start = new Date(list[idx].startedAt);
  const inShift = donations.filter((d) => new Date(d.createdAt) >= start);
  const expected = inShift.reduce((a, d) => a + d.amount, 0) + (await getSettings()).openingFloat;
  list[idx].endedAt = new Date().toISOString();
  list[idx].counted = Number.isInteger(counted) ? counted : 0;
  list[idx].variance = list[idx].counted - expected;
  await shiftsStore.setItem(shiftsKey, list);
  await audit('shift.ended', { id, variance: list[idx].variance });
  notify();
  return list[idx];
}

// ---------- Expenses ----------
export async function getExpenses() {
  const list = await safeGet(expensesStore, 'list', []);
  return Array.isArray(list) ? list : [];
}
export async function saveExpense(e) {
  const list = await getExpenses();
  const idx = list.findIndex((x) => x.id === e.id);
  if (idx >= 0) list[idx] = e; else list.push(e);
  await expensesStore.setItem('list', list);
  await audit('expense.saved', { id: e.id, amount: e.amount, category: e.category });
  notify();
  return e;
}
export async function deleteExpense(id) {
  const list = await getExpenses();
  await expensesStore.setItem('list', list.filter((x) => x.id !== id));
  await audit('expense.deleted', { id });
  notify();
}

// ---------- Inventory (in-kind stock) ----------
export async function getInventory() {
  const list = await safeGet(inventoryStore, 'list', []);
  return Array.isArray(list) ? list : [];
}
export async function adjustInventory(item, delta) {
  const list = await getInventory();
  const idx = list.findIndex((x) => x.item.toLowerCase() === String(item).toLowerCase());
  if (idx >= 0) {
    list[idx].quantity = (list[idx].quantity || 0) + delta;
    list[idx].updatedAt = new Date().toISOString();
  } else if (delta > 0) {
    list.push({ item, quantity: delta, updatedAt: new Date().toISOString() });
  }
  await inventoryStore.setItem('list', list);
  await audit('inventory.adjusted', { item, delta });
  notify();
  return list;
}

// ---------- Refunds / reversals ----------
export async function refundDonation(originalId, reason) {
  requirePermission('donation.refund');
  const donations = await getDonations();
  const orig = donations.find((d) => d.id === originalId);
  if (!orig) return null;
  const r = {
    id: newId(),
    amount: -Math.abs(orig.amount),
    donorName: orig.donorName,
    purpose: orig.purpose,
    mode: orig.mode,
    note: 'Refund: ' + (reason || '') + ' (orig ' + originalId + ')',
    createdAt: new Date().toISOString(),
    campaignId: orig.campaignId,
    photo: '',
    pledgeId: orig.pledgeId,
    donationType: orig.donationType,
    item: orig.item,
    quantity: orig.quantity,
    refundOf: originalId,
  };
  await saveDonation(r);
  await audit('donation.refunded', { original: originalId, refund: r.id, reason });
  return r;
}

// ---------- Split allocations ----------
// A donation may carry allocations: [{campaignId, amount}]. Helper to validate.
export function normalizeAllocations(allocs, total) {
  if (!Array.isArray(allocs)) return [];
  let sum = 0;
  const out = [];
  for (const a of allocs) {
    if (!a || typeof a.campaignId !== 'string') continue;
    const amt = Number.isInteger(a.amount) ? a.amount : Math.round((parseFloat(a.amount) || 0) * 100);
    if (amt <= 0) continue;
    out.push({ campaignId: a.campaignId, amount: amt });
    sum += amt;
  }
  if (total && sum !== total) return out; // caller may warn
  return out;
}

// ---------- Branches / locations ----------
export async function getBranches() {
  const s = await getSettings();
  return Array.isArray(s.branches) ? s.branches : ['Main'];
}
export async function saveBranches(list) {
  await updateSettings({ branches: Array.isArray(list) ? list : [] });
}

// ---------- Donor tiers ----------
export function donorTier(totalPaise) {
  const t = totalPaise || 0;
  if (t >= 10000000) return 'Patron';
  if (t >= 5000000) return 'Sustainer';
  if (t >= 1000000) return 'Supporter';
  return 'Friend';
}

// ---------- Receipt verification ----------
export async function findDonationByCode(code) {
  const donations = await getDonations();
  const c = String(code || '').toUpperCase().replace(/-/g, '').slice(0, 8);
  return donations.find((d) => (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase() === c) || null;
}

// ---------- Recurring pledge collection ----------
export async function collectPledge(pledge, amount, mode) {
  if (!pledge) return null;
  const d = {
    id: newId(),
    amount: Number.isInteger(amount) ? amount : pledge.amount,
    donorName: pledge.donorName || '',
    purpose: pledge.purpose || 'General',
    mode: mode || 'cash',
    note: 'Pledge collection',
    createdAt: new Date().toISOString(),
    campaignId: pledge.campaignId || '',
    photo: '',
    pledgeId: pledge.id,
    donationType: 'cash',
    item: '',
    quantity: 1,
  };
  await saveDonation(d);
  await savePledge({ ...pledge, nextDue: advanceDue(pledge.nextDue, pledge.frequency), lastCollectedAt: new Date().toISOString() });
  return d;
}

function advanceDue(due, frequency) {
  const next = new Date(due || new Date());
  if (frequency === 'weekly') next.setDate(next.getDate() + 7);
  else if (frequency === 'quarterly') next.setMonth(next.getMonth() + 3);
  else if (frequency === 'yearly') next.setFullYear(next.getFullYear() + 1);
  else next.setMonth(next.getMonth() + 1);
  return next.toISOString().slice(0, 10);
}

export async function skipPledge(pledge) {
  if (!pledge) return null;
  const next = { ...pledge, nextDue: advanceDue(pledge.nextDue, pledge.frequency), lastSkippedAt: new Date().toISOString() };
  await savePledge(next);
  return next;
}

export async function togglePledge(pledge) {
  if (!pledge) return null;
  const next = { ...pledge, active: pledge.active === false };
  await savePledge(next);
  return next;
}

// ---------- Sample data ----------
export async function loadSampleData() {
  const existing = await getDonations();
  const ids = new Set(existing.map((d) => d.id));
  const samples = makeSampleDonations();
  let added = 0;
  const list = existing.slice();
  for (const s of samples) {
    if (ids.has(s.id)) continue;
    list.push(s);
    added++;
  }
  await donationsStore.setItem('list', await recomputeDonationChain(list));
  // ensure a sample campaign referenced by donations exists
  const campaigns = await getCampaigns();
  if (!campaigns.some((c) => c.id === 'camp-1')) {
    await saveCampaign({ id: 'camp-1', name: 'Mosque Construction', target: 1000000 });
  }
  // ensure a sample recurring pledge exists
  const pledges = await getPledges();
  if (!pledges.some((p) => p.id === 'pledge-1')) {
    await savePledge({ id: 'pledge-1', donorName: 'Fatima Ali', amount: 100000, purpose: 'Construction', nextDue: new Date().toISOString().slice(0, 10), active: true });
  }
  await audit('sample.loaded', { added });
  notify();
  return added;
}

function makeSampleDonations() {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const mk = (i, daysAgo, amount, donor, purpose, mode, note, campaignId = '') => ({
    id: 'sample-' + i,
    amount,
    donorName: donor,
    purpose,
    mode,
    note,
    campaignId,
    photo: '',
    pledgeId: '',
    createdAt: new Date(now - daysAgo * day + i * 3600000).toISOString(),
  });
  return [
    mk(1, 0, 50000, 'Ahmed Khan', 'General', 'cash', ''),
    mk(2, 0, 100000, 'Fatima Ali', 'Construction', 'easypaisa', 'Monthly', 'camp-1'),
    mk(3, 1, 25000, 'Hassan Raza', 'Prasad', 'cash', ''),
    mk(4, 1, 200000, 'Ayesha Siddiqui', 'Festival', 'cheque', 'Eid donation'),
    mk(5, 2, 15000, 'Bilal Ahmed', 'Maintenance', 'cash', ''),
    mk(6, 2, 75000, 'Zara Malik', 'General', 'easypaisa', ''),
    mk(7, 3, 500000, 'Omar Farooq', 'Construction', 'cheque', 'Large gift', 'camp-1'),
    mk(8, 4, 30000, 'Sana Tariq', 'Prasad', 'cash', ''),
    mk(9, 5, 45000, 'Usman Qureshi', 'Festival', 'easypaisa', ''),
    mk(10, 6, 120000, 'Maryam Nawaz', 'General', 'cash', 'Weekly'),
  ];
}