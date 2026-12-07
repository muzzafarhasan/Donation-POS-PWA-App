import test from 'node:test';
import assert from 'node:assert/strict';

// In-memory localForage so data.js can be imported outside the browser.
const stores = new Map();
globalThis.localforage = {
  createInstance({ storeName }) {
    if (!stores.has(storeName)) stores.set(storeName, new Map());
    const m = stores.get(storeName);
    return {
      async getItem(key) { return m.has(key) ? m.get(key) : null; },
      async setItem(key, value) { m.set(key, value); return value; },
    };
  },
};

const d = await import('../js/data.js');

const donation = (overrides = {}) => ({
  id: 'crdt-1',
  amount: 1000,
  donorName: 'Test Donor',
  purpose: 'General',
  mode: 'cash',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

async function reset() {
  await d.clearAll();
}

test('save, delete, and undo preserve a newer revision than the tombstone', async () => {
  await reset();

  const saved = await d.saveDonation(donation());
  assert.equal((await d.getDonations()).length, 1);
  assert.equal(saved.rev, 1);

  await d.deleteDonation(saved.id);
  assert.equal((await d.getDonations()).length, 0);
  const tomb = (await d.getTombstones())[0];
  assert.equal(tomb.id, saved.id);
  assert.ok(tomb.rev > saved.rev);

  await d.saveDonation(saved);
  const restored = await d.getDonations();
  assert.equal(restored.length, 1);
  assert.ok(restored[0].rev > tomb.rev);
  assert.deepEqual(await d.getTombstones(), []);
});

test('an older tombstone cannot override a newer edit', async () => {
  await reset();
  const saved = await d.saveDonation(donation());
  const edited = await d.saveDonation({ ...saved, amount: 5000 });
  assert.ok(edited.rev > saved.rev);

  await d.mergeRemoteDonations([], [{
    id: edited.id,
    deletedAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    rev: saved.rev,
  }]);

  const live = await d.getDonations();
  assert.equal(live.length, 1);
  assert.equal(live[0].amount, 5000);
  assert.deepEqual(await d.getTombstones(), []);
});

test('a stale device cannot resurrect a deleted donation', async () => {
  await reset();
  const saved = await d.saveDonation(donation());
  await d.deleteDonation(saved.id);
  const tomb = (await d.getTombstones())[0];

  // A stale device still has the original revision.
  await d.mergeRemoteDonations([{ ...saved, rev: saved.rev }], []);

  assert.equal((await d.getDonations()).length, 0);
  const tombstones = await d.getTombstones();
  assert.equal(tombstones.length, 1);
  assert.equal(tombstones[0].rev, tomb.rev);
});

test('a newer delete wins over an older incoming donation', async () => {
  await reset();
  const saved = await d.saveDonation(donation());

  await d.mergeRemoteDonations([{ ...saved, rev: saved.rev }], [{
    id: saved.id,
    deletedAt: '2026-01-03T00:00:00.000Z',
    updatedAt: '2026-01-03T00:00:00.000Z',
    rev: saved.rev + 10,
  }]);

  assert.equal((await d.getDonations()).length, 0);
  assert.equal((await d.getTombstones()).length, 1);
});

test('two live edits converge on the higher revision', async () => {
  await reset();
  const saved = await d.saveDonation(donation());

  await d.mergeRemoteDonations([{ ...saved, amount: 2500, rev: saved.rev + 1, updatedAt: '2026-01-04T00:00:00.000Z' }], []);

  const live = await d.getDonations();
  assert.equal(live.length, 1);
  assert.equal(live[0].amount, 2500);
  assert.equal(live[0].rev, saved.rev + 1);
});
