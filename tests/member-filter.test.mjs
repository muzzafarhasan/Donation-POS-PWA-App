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

const SAMPLE_MEMBERS = [
  { name: 'Ali Khan', contactNo: '03001111111', idCardNo: 'CN-11111' },
  { name: 'Sara Ahmed', contactNo: '03002222222', idCardNo: 'CN-22222' },
  { name: 'Umar Shah', contactNo: '03003333333', idCardNo: '' },
  { name: 'Zara Malik', contactNo: '', idCardNo: 'CN-44444' },
  { name: 'Bilal Raza', contactNo: '03005555555', idCardNo: 'CN-55555' },
  { name: 'Nadia Khan', contactNo: '03006666666', idCardNo: '' },
  { name: 'Farhan Ali', contactNo: '', idCardNo: 'CN-77777' },
];

test('sample members include name, phone, and ID card number', async () => {
  await d.clearAll();

  const members = [];
  for (const m of SAMPLE_MEMBERS) {
    const saved = await d.saveMember(m);
    members.push(saved);
  }

  const list = await d.getMembers();
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of members) {
    const found = byId.get(m.id);
    assert.ok(found);
    assert.equal(found.name, m.name);
    assert.equal(found.contactNo, m.contactNo);
    assert.equal(found.idCardNo, m.idCardNo);
  }

  // ID card numbers are preserved, including empty ones.
  assert.equal(byId.get(members[2].id).idCardNo, '');
  assert.equal(byId.get(members[3].id).contactNo, '');

  // Filter by name or phone or ID card number works on the raw data.
  const search = (query) => list.filter((m) =>
    (m.name + ' ' + m.contactNo + ' ' + m.idCardNo).trim().toLowerCase().includes(query.toLowerCase())
  );
  assert.ok(search('ali').some((m) => m.name.includes('Ali')));
  assert.ok(search('03002222222').some((m) => m.contactNo === '03002222222'));
  assert.ok(search('cn-44444').some((m) => m.idCardNo === 'CN-44444'));

  // No duplicate ID card numbers and no duplicate contact numbers.
  const cardSet = new Set();
  for (const m of list) {
    if (m.idCardNo) {
      assert.ok(!cardSet.has(m.idCardNo), 'duplicate idCardNo ' + m.idCardNo);
      cardSet.add(m.idCardNo);
    }
  }
  const contactSet = new Set();
  for (const m of list) {
    if (m.contactNo) {
      assert.ok(!contactSet.has(m.contactNo), 'duplicate contactNo ' + m.contactNo);
      contactSet.add(m.contactNo);
    }
  }
});
