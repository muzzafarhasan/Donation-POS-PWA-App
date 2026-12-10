// Cloud backup module: Google Drive (appDataFolder) adapter.
// Uses Google Identity Services (GIS) for browser OAuth; no backend required.
// Stores access token in localStorage; client ID in settings.

import { getSettings, updateSettings, exportBackup, encryptBackup, decryptBackup, audit, validateBackup } from './data.js';
import * as i18n from './i18n.js';

const TOKEN_KEY = 'dp_gdrive_token';
const PASS_KEY = 'dp_cloud_pass_session';
const DEVICE_SECRET_KEY = 'dp_cloud_device_secret';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECOVERY_CODE_LENGTH = 20;
const GIS_SRC = 'https://accounts.google.com/gsi/client';

export function setSessionPassphrase(pass) {
  try {
    if (pass) sessionStorage.setItem(PASS_KEY, pass);
    else sessionStorage.removeItem(PASS_KEY);
  } catch (e) {}
}

export function getSessionPassphrase() {
  try { return sessionStorage.getItem(PASS_KEY) || ''; } catch (e) { return ''; }
}

export function clearSessionPassphrase() { setSessionPassphrase(''); }

// ---------- Device-derived key ----------
// A random backup key is wrapped twice: once with a secret stored only in this
// browser (so scheduled backups work after restart) and once with a one-time
// recovery code that is shown to the user and never stored. Encrypted cloud
// backups carry the recovery-wrapped copy so a new device can recover the key.

function bytesToB64(bytes) {
  let bin = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin);
}

function b64ToBytes(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomB64(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytesToB64(bytes);
}

function generateRecoveryCode() {
  const bytes = new Uint8Array(RECOVERY_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes).map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join('');
  return 'DPOS-' + body.match(/.{1,4}/g).join('-');
}

function normalizeRecoveryCode(code) {
  const compact = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length === RECOVERY_CODE_LENGTH + 4 && compact.startsWith('DPOS')) return compact.slice(4);
  return compact.length === RECOVERY_CODE_LENGTH ? compact : '';
}

async function deriveWrappingKey(secret, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function wrapBackupKey(backupKey, secret) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveWrappingKey(secret, salt);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(backupKey));
  return { salt: bytesToB64(salt), iv: bytesToB64(iv), data: bytesToB64(data) };
}

async function unwrapBackupKey(wrap, secret) {
  if (!wrap || typeof wrap.salt !== 'string' || typeof wrap.iv !== 'string' || typeof wrap.data !== 'string') {
    throw new Error('Invalid key envelope');
  }
  const key = await deriveWrappingKey(secret, b64ToBytes(wrap.salt));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(wrap.iv) }, key, b64ToBytes(wrap.data));
  return new TextDecoder().decode(plain);
}

export async function enableDeviceKey() {
  const s = await getSettings();
  if (s.cloudKeyMode === 'device' && s.cloudKeyEnvelope) throw new Error(i18n.tr('Device key is already enabled.'));
  const backupKey = randomB64(32);
  const deviceSecret = randomB64(32);
  const code = generateRecoveryCode();
  const deviceWrap = await wrapBackupKey(backupKey, deviceSecret);
  const recoveryWrap = await wrapBackupKey(backupKey, normalizeRecoveryCode(code));
  const envelope = {
    version: 1,
    createdAt: new Date().toISOString(),
    deviceWrap,
    recoveryWrap,
  };
  try {
    localStorage.setItem(DEVICE_SECRET_KEY, deviceSecret);
  } catch (e) {
    throw new Error(i18n.tr('Could not store the device key in this browser.'));
  }
  try {
    await updateSettings({ cloudKeyMode: 'device', cloudKeyEnvelope: envelope });
  } catch (e) {
    try { localStorage.removeItem(DEVICE_SECRET_KEY); } catch (e2) {}
    throw e;
  }
  try { await audit('cloud.key.enabled', { mode: 'device' }); } catch (e) {}
  return { code };
}

export async function getDeviceKey() {
  try {
    const s = await getSettings();
    if (s.cloudKeyMode !== 'device' || !s.cloudKeyEnvelope) return '';
    const secret = localStorage.getItem(DEVICE_SECRET_KEY);
    if (!secret) return '';
    return await unwrapBackupKey(s.cloudKeyEnvelope.deviceWrap, secret);
  } catch (e) {
    return '';
  }
}

export async function getDeviceKeyEnvelope() {
  const s = await getSettings();
  return s.cloudKeyMode === 'device' ? s.cloudKeyEnvelope : null;
}

export async function newRecoveryCode() {
  const backupKey = await getDeviceKey();
  if (!backupKey) throw new Error(i18n.tr('Device key is not available on this device.'));
  const s = await getSettings();
  const code = generateRecoveryCode();
  const recoveryWrap = await wrapBackupKey(backupKey, normalizeRecoveryCode(code));
  const envelope = {
    ...(s.cloudKeyEnvelope || {}),
    version: 1,
    recoveryWrap,
    recoveryRotatedAt: new Date().toISOString(),
  };
  await updateSettings({ cloudKeyEnvelope: envelope });
  try { await audit('cloud.key.recovery_rotated', {}); } catch (e) {}
  return { code };
}

export async function recoverDeviceKey(code, fileId) {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) throw new Error(i18n.tr('Enter a valid recovery code.'));
  let envelope = null;
  let payload = null;
  if (fileId) {
    payload = await fetchBackupPayload(fileId);
    envelope = payload && payload.keyEnvelope;
  } else {
    const s = await getSettings();
    envelope = s.cloudKeyEnvelope;
  }
  if (!envelope || !envelope.recoveryWrap) {
    throw new Error(i18n.tr('No device key found. Select an encrypted cloud backup or enable a device key first.'));
  }
  let backupKey;
  try {
    backupKey = await unwrapBackupKey(envelope.recoveryWrap, normalized);
  } catch (e) {
    throw new Error(i18n.tr('Invalid recovery code.'));
  }
  if (payload && payload.encrypted) {
    try {
      await decryptBackup(payload, backupKey);
    } catch (e) {
      throw new Error(i18n.tr('The recovery code does not match this backup.'));
    }
  }
  const deviceSecret = randomB64(32);
  const deviceWrap = await wrapBackupKey(backupKey, deviceSecret);
  const nextEnvelope = {
    ...envelope,
    version: 1,
    deviceWrap,
    recoveredAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(DEVICE_SECRET_KEY, deviceSecret);
  } catch (e) {
    throw new Error(i18n.tr('Could not store the device key in this browser.'));
  }
  try {
    await updateSettings({ cloudKeyMode: 'device', cloudKeyEnvelope: nextEnvelope });
  } catch (e) {
    try { localStorage.removeItem(DEVICE_SECRET_KEY); } catch (e2) {}
    throw e;
  }
  try { await audit('cloud.key.recovered', { fromBackup: !!fileId }); } catch (e) {}
  return { recovered: true };
}

export async function disableDeviceKey() {
  await updateSettings({ cloudKeyMode: '', cloudKeyEnvelope: null });
  try { localStorage.removeItem(DEVICE_SECRET_KEY); } catch (e) {}
  try { await audit('cloud.key.disabled', {}); } catch (e) {}
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector('script[src="' + src + '"]')) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.async = true; s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load ' + src));
    document.head.appendChild(s);
  });
}

function readToken() {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw);
    if (t && t.accessToken && t.tokenExpiry > Date.now() + 30000) return t;
  } catch (e) {}
  return null;
}

export function isConnected() {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return false;
    const t = JSON.parse(raw);
    return !!(t && t.accessToken);
  } catch (e) { return false; }
}

export function disconnect() {
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
}

export async function connect() {
  const s = await getSettings();
  const clientId = (s.gdriveClientId || '').trim();
  if (!clientId) throw new Error(i18n.tr('Set Google OAuth client ID first'));
  await loadScript(GIS_SRC);
  return new Promise((resolve, reject) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (r) => {
        if (r.error || !r.access_token) { reject(new Error(r.error_description || r.error || i18n.tr('OAuth failed'))); return; }
        const tok = { accessToken: r.access_token, tokenExpiry: Date.now() + (r.expires_in || 3500) * 1000 };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(tok));
        resolve(tok);
      },
    });
    tc.requestAccessToken({ prompt: 'consent' });
  });
}

async function getToken() {
  const t = readToken();
  if (t) return t.accessToken;
  // try silent refresh
  try {
    const s = await getSettings();
    const clientId = (s.gdriveClientId || '').trim();
    if (!clientId) return null;
    await loadScript(GIS_SRC);
    return await new Promise((resolve) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.appdata',
        callback: (r) => {
          if (r.error || !r.access_token) { resolve(null); return; }
          const tok = { accessToken: r.access_token, tokenExpiry: Date.now() + (r.expires_in || 3500) * 1000 };
          localStorage.setItem(TOKEN_KEY, JSON.stringify(tok));
          resolve(tok.accessToken);
        },
      });
      tc.requestAccessToken({ prompt: '' });
    });
  } catch (e) { return null; }
}

export async function listBackups() {
  const token = await getToken();
  if (!token) throw new Error(i18n.tr('Not connected to Google Drive'));
  const res = await fetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime%20desc', {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) throw new Error(i18n.tr('List failed:') + ' ' + res.status);
  const j = await res.json();
  return (j.files || []).filter((f) => /donation-pos-backup/i.test(f.name || ''));
}

export async function uploadBackup(data, passphrase, opts = {}) {
  const token = await getToken();
  if (!token) throw new Error(i18n.tr('Not connected to Google Drive'));
  let payload = data;
  if (passphrase) {
    payload = await encryptBackup(data, passphrase);
    if (opts.keyEnvelope && opts.keyEnvelope.recoveryWrap) payload.keyEnvelope = opts.keyEnvelope;
  }
  const content = JSON.stringify(payload);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
  const name = opts.name || ('donation-pos-backup-' + stamp + '.json');
  const metadata = { name, parents: ['appDataFolder'], description: passphrase ? 'encrypted' : 'plain' };
  const boundary = '-------' + Date.now().toString(16);
  const body = [
    '--' + boundary,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    '--' + boundary,
    'Content-Type: application/json',
    '',
    content,
    '--' + boundary + '--',
  ].join('\r\n');
  const url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + boundary },
    body,
  });
  if (!res.ok) throw new Error(i18n.tr('Upload failed:') + ' ' + res.status + ' ' + (await res.text()));
  const j = await res.json();
  await updateSettings({ lastCloudBackupAt: new Date().toISOString() });
  try { await audit('cloud.backup.uploaded', { fileId: j.id, encrypted: !!passphrase }); } catch (e) {}
  if (opts.retention) { try { await rotateBackups(opts.retention); } catch (e) { console.error(e); } }
  return j;
}

export async function rotateBackups(retention) {
  const token = await getToken();
  if (!token) return 0;
  const files = (await listBackups()).slice().sort((a, b) => (a.modifiedTime || '').localeCompare(b.modifiedTime || ''));
  const keep = Math.max(1, retention || 5);
  const remove = files.slice(0, Math.max(0, files.length - keep));
  for (const f of remove) {
    try {
      await fetch('https://www.googleapis.com/drive/v3/files/' + f.id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    } catch (e) { console.error('rotate failed', e); }
  }
  return remove.length;
}

export async function verifyBackup(fileId, passphrase) {
  const obj = await downloadBackup(fileId, passphrase);
  const v = validateBackup(obj);
  return { ok: v.ok, error: v.error || '', donations: v.ok ? obj.donations.length : 0, encrypted: !!passphrase };
}

async function fetchBackupPayload(fileId) {
  const token = await getToken();
  if (!token) throw new Error(i18n.tr('Not connected to Google Drive'));
  const res = await fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) throw new Error(i18n.tr('Download failed:') + ' ' + res.status);
  return res.json();
}

export async function downloadBackup(fileId, passphrase) {
  let obj = await fetchBackupPayload(fileId);
  if (obj && obj.encrypted) obj = await decryptBackup(obj, passphrase || '');
  return obj;
}

// Works out the passphrase, key envelope and Keep rotation that every cloud
// upload must use. Scheduled backups, "Back up now" and merges all go through
// this one function, so they encrypt and rotate in the same way.
// `locked` means encryption is on but neither the device key nor a session
// passphrase is available, so an encrypted upload cannot be made.
export async function getUploadPlan() {
  const s = await getSettings();
  const plan = {
    pass: getSessionPassphrase(),
    keyEnvelope: null,
    retention: s.cloudBackupRetention || 5,
    encrypted: false,
    locked: false,
  };
  if (s.cloudEncrypt) {
    let pass = '';
    if (s.cloudKeyMode === 'device') {
      pass = await getDeviceKey();
      if (pass) plan.keyEnvelope = s.cloudKeyEnvelope;
    }
    if (!pass) pass = plan.pass;
    plan.pass = pass;
    plan.locked = !pass;
  }
  plan.encrypted = !!plan.pass;
  return plan;
}

// True when a cloud backup must carry the device key envelope, so a merge
// keeps the recovery copy with the data.
export function hasKeyEnvelope(plan) {
  return !!(plan && plan.keyEnvelope && plan.keyEnvelope.recoveryWrap);
}

export async function autoBackupIfNeeded() {
  const s = await getSettings();
  if (s.cloudAutoBackup === false) return false;
  if (!isConnected()) return false;
  const last = s.lastCloudBackupAt;
  const days = s.backupScheduleDays || 7;
  const stale = !last || (Date.now() - Date.parse(last)) > days * 24 * 60 * 60 * 1000;
  if (!stale) return false;
  try {
    const plan = await getUploadPlan();
    if (plan.locked) {
      // Device key unavailable and no session passphrase; skip until the user
      // re-enters a passphrase or recovers the device key.
      try { await audit('cloud.backup.skipped', { reason: s.cloudKeyMode === 'device' ? 'device key unavailable' : 'no session passphrase' }); } catch (e) {}
      return false;
    }
    const data = await exportBackup();
    const file = await uploadBackup(data, plan.pass || undefined, { retention: plan.retention, keyEnvelope: plan.keyEnvelope });
    if (s.cloudEncrypt) {
      const check = await verifyBackup(file.id, plan.pass);
      await audit('cloud.backup.verified', { ok: check.ok, donations: check.donations });
    }
    return true;
  } catch (e) {
    console.error('auto cloud backup failed', e);
    return false;
  }
}