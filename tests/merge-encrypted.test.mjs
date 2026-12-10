import test from 'node:test';
import assert from 'node:assert/strict';

// In-memory storage so the modules can run outside the browser.
const stores = new Map();
globalThis.localforage = {
  createInstance({ storeName }) {
    if (!stores.has(storeName)) stores.set(storeName, new Map());
    const m = stores.get(storeName);
    return {
      async getItem(key) { return m.has(key) ? m.get(key) : null; },
      async setItem(key, value) { m.set(key, value); return value; },
      async removeItem(key) { m.delete(key); },
      async clear() { m.clear(); },
    };
  },
};

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
}
globalThis.localStorage = memoryStorage();
globalThis.sessionStorage = memoryStorage();

// A fake Google Drive that keeps uploaded files in memory.
const files = new Map();
const calls = { uploads: 0, deletes: 0 };
let uploadSeq = 0;

const ok = (obj, status = 200) => ({ ok: true, status, json: async () => obj, text: async () => JSON.stringify(obj) });
const fail = (status, text) => ({ ok: false, status, json: async () => ({}), text: async () => text });

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const method = (opts.method || 'GET').toUpperCase();
  if (u.includes('/upload/drive/v3/files')) {
    calls.uploads += 1;
    const boundary = opts.headers['Content-Type'].split('boundary=')[1];
    const parts = String(opts.body).split('--' + boundary);
    const bodyOf = (part) => part.slice(part.indexOf('\r\n\r\n') + 4).trim();
    const meta = JSON.parse(bodyOf(parts[1]));
    const payload = JSON.parse(bodyOf(parts[2]));
    uploadSeq += 1;
    const id = 'upload-' + uploadSeq;
    const modifiedTime = new Date(Date.UTC(2026, 4, 2, 0, uploadSeq)).toISOString();
    files.set(id, { id, name: meta.name, modifiedTime, payload });
    return ok({ id, name: meta.name });
  }
  if (method === 'DELETE') {
    calls.deletes += 1;
    files.delete(u.split('/files/')[1].split('?')[0]);
    return { ok: true, status: 204, json: async () => ({}), text: async () => '' };
  }
  if (u.includes('alt=media')) {
    const id = u.split('/files/')[1].split('?')[0];
    const file = files.get(id);
    if (!file) return fail(404, 'missing');
    return ok(file.payload);
  }
  if (u.includes('spaces=appDataFolder')) {
    return ok({ files: [...files.values()].map((f) => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime })) });
  }
  throw new Error('unexpected fetch ' + u);
};

const d = await import('../js/data.js');
const cloud = await import('../js/cloudBackup.js');
const sync = await import('../js/sync.js');

const donation = (overrides = {}) => ({
  id: 'local-1',
  amount: 1500,
  donorName: 'Local Donor',
  purpose: 'General',
  mode: 'cash',
  createdAt: '2026-05-01T09:00:00.000Z',
  ...overrides,
});

function seedCloudBackup(id, name, modifiedTime, payload) {
  files.set(id, { id, name, modifiedTime, payload });
}

test('a merge upload is encrypted, carries the device key envelope and rotates with Keep', async () => {
  await d.clearAll();
  files.clear();
  calls.uploads = 0;
  calls.deletes = 0;
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();

  await d.updateSettings({ gdriveClientId: 'test.apps.googleusercontent.com', cloudEncrypt: true, cloudBackupRetention: 2 });
  globalThis.localStorage.setItem('dp_gdrive_token', JSON.stringify({ accessToken: 'test-token', tokenExpiry: Date.now() + 3600000 }));

  const { code } = await cloud.enableDeviceKey();
  assert.ok(code);
  const deviceKey = await cloud.getDeviceKey();
  assert.ok(deviceKey);

  // The cloud already holds an encrypted backup with another device's donation,
  // plus older files that the Keep setting should remove.
  const remote = { version: 1, exportedAt: '2026-05-01T08:00:00.000Z', donations: [donation({ id: 'remote-1', donorName: 'Remote Donor' })], members: [], settings: {}, campaigns: [], pledges: [], tombstones: [] };
  seedCloudBackup('cloud-latest', 'donation-pos-backup-latest.json', '2026-05-01T08:00:00.000Z', await d.encryptBackup(remote, deviceKey));
  seedCloudBackup('old-1', 'donation-pos-backup-old1.json', '2026-04-01T00:00:00.000Z', { donations: [] });
  seedCloudBackup('old-2', 'donation-pos-backup-old2.json', '2026-04-02T00:00:00.000Z', { donations: [] });
  seedCloudBackup('old-3', 'donation-pos-backup-old3.json', '2026-04-03T00:00:00.000Z', { donations: [] });

  const saved = await d.saveDonation(donation());
  sync.markPending(saved.id);
  assert.equal(sync.pendingCount(), 1);

  const res = await sync.mergePending();
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(sync.pendingCount(), 0);
  assert.equal(calls.uploads, 1);

  // The one uploaded file is encrypted and carries the recovery copy of the key.
  const uploaded = [...files.values()].find((f) => f.id.startsWith('upload-'));
  assert.ok(uploaded, 'an upload must exist');
  assert.equal(uploaded.payload.encrypted, true);
  assert.ok(uploaded.payload.keyEnvelope && uploaded.payload.keyEnvelope.recoveryWrap, 'missing key envelope');
  assert.equal(typeof uploaded.payload.keyEnvelope.recoveryWrap.data, 'string');
  assert.equal(uploaded.payload.donations, undefined, 'the uploaded file must not be plain JSON');

  // The encrypted payload holds both donations and opens with the device key.
  const opened = await d.decryptBackup(uploaded.payload, deviceKey);
  const ids = opened.donations.map((x) => x.id).sort();
  assert.deepEqual(ids, ['local-1', 'remote-1']);

  // Keep 2: five files became two, so three older files were deleted.
  assert.equal(calls.deletes, 3);
  assert.equal(files.size, 2);
});

test('a merge stops without uploading when encryption is on but the device key is locked', async () => {
  await d.updateSettings({ cloudEncrypt: true });
  globalThis.sessionStorage.clear();
  globalThis.localStorage.removeItem('dp_cloud_device_secret');

  const before = calls.uploads;
  const saved = await d.saveDonation(donation({ id: 'local-2', createdAt: '2026-05-01T10:00:00.000Z' }));
  sync.markPending(saved.id);

  const res = await sync.mergePending();
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'encryption-locked');
  assert.equal(calls.uploads, before, 'nothing may be uploaded');
  assert.equal(sync.pendingCount(), 1, 'the pending donation must stay');
});
