// Cloud backup module: Google Drive (appDataFolder) adapter.
// Uses Google Identity Services (GIS) for browser OAuth; no backend required.
// Stores access token in localStorage; client ID in settings.

import { getSettings, updateSettings, exportBackup, encryptBackup, decryptBackup, audit } from './data.js';

const TOKEN_KEY = 'dp_gdrive_token';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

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
  if (!clientId) throw new Error('Set Google OAuth client ID first');
  await loadScript(GIS_SRC);
  return new Promise((resolve, reject) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (r) => {
        if (r.error || !r.access_token) { reject(new Error(r.error_description || r.error || 'OAuth failed')); return; }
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
  if (!token) throw new Error('Not connected to Google Drive');
  const res = await fetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime%20desc', {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('List failed: ' + res.status);
  const j = await res.json();
  return (j.files || []).filter((f) => /donation-pos-backup/i.test(f.name || ''));
}

export async function uploadBackup(data, passphrase) {
  const token = await getToken();
  if (!token) throw new Error('Not connected to Google Drive');
  let payload = data;
  if (passphrase) payload = await encryptBackup(data, passphrase);
  const content = JSON.stringify(payload);
  const files = await listBackups();
  const existing = files.find((f) => f.name === 'donation-pos-backup.json');
  const metadata = { name: 'donation-pos-backup.json', parents: ['appDataFolder'] };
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
  const url = existing
    ? 'https://www.googleapis.com/upload/drive/v3/files/' + existing.id + '?uploadType=multipart'
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res = await fetch(url, {
    method: existing ? 'PATCH' : 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + boundary },
    body,
  });
  if (!res.ok) throw new Error('Upload failed: ' + res.status + ' ' + (await res.text()));
  const j = await res.json();
  await updateSettings({ lastCloudBackupAt: new Date().toISOString() });
  try { await audit('cloud.backup.uploaded', { fileId: j.id }); } catch (e) {}
  return j;
}

export async function downloadBackup(fileId, passphrase) {
  const token = await getToken();
  if (!token) throw new Error('Not connected to Google Drive');
  const res = await fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Download failed: ' + res.status);
  let obj = await res.json();
  if (obj && obj.encrypted) obj = await decryptBackup(obj, passphrase || '');
  return obj;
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
    const data = await exportBackup();
    const pass = ''; // passphrase not stored; auto-backup unencrypted by default
    await uploadBackup(data, pass || undefined);
    return true;
  } catch (e) {
    console.error('auto cloud backup failed', e);
    return false;
  }
}