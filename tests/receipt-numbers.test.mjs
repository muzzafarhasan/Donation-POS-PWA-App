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

test('new donations get a gap-free receipt number', async () => {
  await d.clearAll();
  const a = await d.saveDonation({ id: 'd1', amount: 1000, purpose: 'General', mode: 'cash', createdAt: '2026-01-01T00:00:00.000Z' });
  const b = await d.saveDonation({ id: 'd2', amount: 2500, purpose: 'General', mode: 'cash', createdAt: '2026-01-02T00:00:00.000Z' });
  const c = await d.saveDonation({ id: 'd3', amount: 500, purpose: 'General', mode: 'cash', createdAt: '2026-01-03T00:00:00.000Z' });

  // Numbers go up by one for each new donation and are never reused.
  assert.ok(a.receiptNo > 0);
  assert.equal(b.receiptNo, a.receiptNo + 1);
  assert.equal(c.receiptNo, a.receiptNo + 2);
  assert.equal(d.formatReceiptNo(1), 'R-000001');
  assert.equal(d.formatReceiptNo(0), '');

  const saved = await d.getDonations();
  assert.deepEqual(d.checkReceiptNumbers(saved), {
    ok: true, count: 3, max: c.receiptNo, duplicates: [], gaps: [], missing: 0,
  });
});

test('an update keeps the receipt number of the donation', async () => {
  await d.clearAll();
  const a = await d.saveDonation({ id: 'd1', amount: 1000, purpose: 'General', mode: 'cash', createdAt: '2026-01-01T00:00:00.000Z' });
  const again = await d.saveDonation({ id: 'd1', amount: 1200, purpose: 'General', mode: 'cash', createdAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(again.receiptNo, a.receiptNo);
  assert.equal((await d.getDonations()).length, 1);
});

test('the receipt number check finds repeats, gaps and missing numbers', () => {
  const r = d.checkReceiptNumbers([{ receiptNo: 1 }, { receiptNo: 3 }, { receiptNo: 3 }, {}]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.duplicates, [3]);
  assert.deepEqual(r.gaps, [2]);
  assert.equal(r.missing, 1);
  assert.equal(r.count, 3);
  assert.equal(r.max, 3);
});

test('duplicate members are paired by phone and name', () => {
  const members = [
    { id: 'm1', name: 'Ali Khan', contactNo: '0300-1111111', idCardNo: 'A-1' },
    { id: 'm2', name: 'Ali Khan', contactNo: '03001111111', idCardNo: 'A-2' },
    { id: 'm3', name: 'Sara Ahmed', contactNo: '0300-2222222', idCardNo: 'A-3' },
  ];
  const pairs = d.findDuplicateMembers(members, [{ memberId: 'm2' }, { memberId: 'm2' }]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].keep.id, 'm2', 'the record with more donations is kept');
  assert.equal(pairs[0].drop.id, 'm1');
  assert.equal(pairs[0].reason, 'Same phone number');
});

test('members with different names and numbers are not paired', () => {
  const members = [
    { id: 'm1', name: 'Ali Khan', contactNo: '0300-1111111', idCardNo: 'A-1' },
    { id: 'm2', name: 'Sara Ahmed', contactNo: '0300-2222222', idCardNo: 'A-2' },
  ];
  assert.equal(d.findDuplicateMembers(members, []).length, 0);
});
