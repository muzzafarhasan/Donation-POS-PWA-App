import { getSettings, saveDonation, newId, getCampaigns, detectAnomalies, getDonations, getBranches, adjustInventory, normalizeAllocations, getMembers } from '../data.js';
import * as sync from '../sync.js';
import { formatMoney, paiseFromBuffer, paiseToBuffer, isValidAmount } from '../format.js';
import { compressImageFile } from '../image.js';
import * as i18n from '../i18n.js';

export const title = 'New donation';

let buffer = '';
let submitToken = '';
let submitting = false;
let photoData = '';

export async function render(container) {
  submitToken = newId();
  submitting = false;
  const settings = await getSettings();
  const purposes = settings.purposes || [];
  container.innerHTML = `
    <div class="container py-3">
      <form id="donate-form" novalidate>
        <div class="mb-3">
                     <label for="amount" class="form-label">Amount (Rs)</label>
          <input type="text" inputmode="decimal" class="form-control form-control-lg" id="amount" value="${escapeAttr(buffer)}" placeholder="0" autocomplete="off">
          <div class="invalid-feedback" id="amount-err">Enter a valid amount greater than zero.</div>
        </div>
        <div class="d-flex flex-wrap gap-2 mb-3">
                     <button type="button" class="btn btn-outline-secondary quick" data-amt="10000">+Rs 100</button>
                     <button type="button" class="btn btn-outline-secondary quick" data-amt="50000">+Rs 500</button>
                     <button type="button" class="btn btn-outline-secondary quick" data-amt="100000">+Rs 1000</button>
                     <button type="button" class="btn btn-outline-secondary quick" data-amt="500000">+Rs 5000</button>
        </div>
        <div class="num-pad mb-3" id="num-pad">
          <div class="d-grid gap-2" style="grid-template-columns: repeat(4, 1fr);">
            ${[1,2,3,4,5,6,7,8,9].map((n) => `<button type="button" class="btn btn-outline-primary num-key" data-key="${n}" aria-label="Digit ${n}">${n}</button>`).join('')}
            <button type="button" class="btn btn-outline-primary num-key" data-key="0" aria-label="Digit 0">0</button>
            <button type="button" class="btn btn-outline-primary num-key" data-key="." aria-label="Decimal point">.</button>
            <button type="button" class="btn btn-outline-warning num-key" data-action="back" aria-label="Backspace">⌫</button>
          </div>
          <button type="button" class="btn btn-outline-danger num-key w-100 mt-2" data-action="clear" aria-label="Clear amount">Clear</button>
        </div>
        <div class="mb-3">
          <label for="dtype" class="form-label">Donation type</label>
          <select class="form-select" id="dtype">
            <option value="cash">Cash / monetary</option>
            <option value="inkind">In-kind (goods)</option>
          </select>
        </div>
        <div class="mb-3" id="inkind-fields" style="display:none;">
          <label class="form-label">Item</label>
          <input type="text" class="form-control mb-2" id="item" placeholder="Item description">
          <label class="form-label">Quantity</label>
          <input type="number" class="form-control" id="quantity" value="1" min="1">
        </div>
        <div class="mb-3">
          <label for="donor-member" class="form-label">Member</label>
          <div class="position-relative">
            <input type="text" class="form-control" id="donor-member" placeholder="Search by name, phone, or ID card no" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="member-options" aria-autocomplete="list">
            <div id="member-options" class="list-group position-absolute w-100 shadow-sm d-none" role="listbox" style="z-index:1080;max-height:240px;overflow-y:auto;"></div>
          </div>
          <input type="hidden" id="donor-member-id" value="walkin">
          <div class="small text-muted mt-1">Type to search by name, phone, or ID card number.</div>
        </div>
        <div class="mb-3">
          <label for="purpose" class="form-label">Purpose</label>
          <select class="form-select" id="purpose">
            ${purposes.map((p) => `<option value="${escapeAttr(p)}">${escapeHtml(p)}</option>`).join('')}
          </select>
        </div>
        <div class="mb-3" id="branch-wrap">
          <label for="branch" class="form-label">Branch / location</label>
          <select class="form-select" id="branch"></select>
        </div>
        <div class="mb-3" id="campaign-wrap">
          <label for="campaign" class="form-label">Campaign (optional)</label>
          <select class="form-select" id="campaign"><option value="">— None —</option></select>
          <div class="form-check mt-2">
            <input class="form-check-input" type="checkbox" id="split-campaigns">
            <label class="form-check-label small" for="split-campaigns">Split across multiple campaigns</label>
          </div>
          <div id="alloc-wrap" style="display:none;" class="mt-2">
            <div id="alloc-rows"></div>
            <div class="small text-muted mt-1">Allocated: <span id="alloc-sum">Rs 0.00</span> / <span id="alloc-total">Rs 0.00</span></div>
          </div>
        </div>
        <div class="mb-3">
          <label for="photo" class="form-label">Reference image (bank check, pay order, or slip) (optional)</label>
          <input type="file" accept="image/*" capture="environment" class="form-control" id="photo">
          <div class="small text-muted mt-1">Upload a clear photo of a bank check, pay order, deposit slip, or other donation reference.</div>
          <div id="photo-preview" class="mt-2" style="display:none;">
            <img id="photo-preview-img" alt="Reference image preview" class="img-fluid rounded" style="max-height:220px;">
          </div>
        </div>
        <div class="mb-3">
          <label class="form-label">Payment mode</label>
          <div class="d-flex flex-wrap gap-3">
            <div class="form-check">
              <input class="form-check-input" type="radio" name="mode" id="mode-cash" value="cash" checked>
              <label class="form-check-label" for="mode-cash">Cash</label>
            </div>
            <div class="form-check">
                             <input class="form-check-input" type="radio" name="mode" id="mode-easypaisa" value="easypaisa">
               <label class="form-check-label" for="mode-easypaisa">EasyPaisa</label>
            </div>
            <div class="form-check">
              <input class="form-check-input" type="radio" name="mode" id="mode-cheque" value="cheque">
              <label class="form-check-label" for="mode-cheque">Cheque</label>
            </div>
          </div>
        </div>
        <div class="mb-3">
          <label for="note" class="form-label">Note</label>
          <textarea class="form-control" id="note" rows="2"></textarea>
        </div>
        <button type="submit" class="btn btn-success btn-lg w-100">Save donation</button>
      </form>
    </div>`;
  // populate campaigns
  const campaigns = await getCampaigns();
  const campSel = container.querySelector('#campaign');
  if (campSel) {
    campSel.innerHTML = '<option value="">— None —</option>' + campaigns.map((c) => `<option value="${escapeAttr(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  }
  const allocRows = container.querySelector('#alloc-rows');
  const allocWrap = container.querySelector('#alloc-wrap');
  const splitCb = container.querySelector('#split-campaigns');
  const renderAllocRows = () => {
    if (!allocRows) return;
    allocRows.innerHTML = campaigns.map((c) => `
      <div class="alloc-row mb-1">
        <input type="checkbox" class="form-check-input alloc-check" data-id="${escapeAttr(c.id)}" id="alloc-${escapeAttr(c.id)}">
        <label class="form-check-label small flex-grow-1 alloc-name" for="alloc-${escapeAttr(c.id)}">${escapeHtml(c.name)}</label>
        <input type="text" inputmode="decimal" class="form-control form-control-sm alloc-amt" data-id="${escapeAttr(c.id)}" placeholder="0.00" disabled>
      </div>`).join('') || '<div class="text-muted small">No campaigns.</div>';
    allocRows.querySelectorAll('.alloc-check').forEach((cb) => {
      cb.addEventListener('change', () => {
        const amt = allocRows.querySelector(`.alloc-amt[data-id="${cb.dataset.id}"]`);
        if (amt) amt.disabled = !cb.checked;
        updateAllocSum();
      });
    });
    allocRows.querySelectorAll('.alloc-amt').forEach((inp) => {
      inp.addEventListener('input', updateAllocSum);
    });
  };
  const updateAllocSum = () => {
    const sumEl = container.querySelector('#alloc-sum');
    const totalEl = container.querySelector('#alloc-total');
    let sum = 0;
    allocRows.querySelectorAll('.alloc-amt').forEach((inp) => {
      const cb = allocRows.querySelector(`.alloc-check[data-id="${inp.dataset.id}"]`);
      if (cb && cb.checked) {
        const p = paiseFromBuffer(inp.value);
        if (Number.isInteger(p)) sum += p;
      }
    });
    if (sumEl) sumEl.textContent = formatMoney ? formatMoney(sum) : ('Rs ' + (sum/100).toFixed(2));
    const paise = paiseFromBuffer(buffer);
    if (totalEl) totalEl.textContent = (Number.isInteger(paise) ? formatMoney(paise) : 'Rs 0.00');
  };
  renderAllocRows();
  if (splitCb) {
    splitCb.addEventListener('change', () => {
      if (allocWrap) allocWrap.style.display = splitCb.checked ? '' : 'none';
      const campWrap = container.querySelector('#campaign');
      if (campWrap) campWrap.disabled = !!splitCb.checked;
      updateAllocSum();
    });
  }
  const branches = await getBranches();
  const branchSel = container.querySelector('#branch');
  if (branchSel) {
    branchSel.innerHTML = branches.map((b) => `<option value="${escapeAttr(b)}">${escapeHtml(b)}</option>`).join('');
  }
  const members = await getMembers();
  const memberInput = container.querySelector('#donor-member');
  const memberList = container.querySelector('#member-options');
  const memberIdInput = container.querySelector('#donor-member-id');
  const memberLabel = (m) => m.name + (m.contactNo ? ' · ' + m.contactNo : '');
  const memberSearchText = (m) => (m.name + ' ' + m.contactNo + ' ' + (m.idCardNo || '')).trim();
  let selectedMember = members.find((m) => m.id === 'walkin') || members[0] || { id: 'walkin', name: 'Walk-in', contactNo: '' };
  let filteredMembers = [];
  let activeIndex = -1;

  const paintMemberRows = () => {
    if (!memberList) return;
    memberList.innerHTML = filteredMembers.map((m, i) => `<button type="button" class="list-group-item list-group-item-action${i === activeIndex ? ' active' : ''}" role="option" aria-selected="${i === activeIndex}" data-id="${escapeAttr(m.id)}">${escapeHtml(m.name)}${m.contactNo ? `<span class="small text-muted ms-2">${escapeHtml(m.contactNo)}</span>` : ''}${m.idCardNo ? `<span class="small text-muted ms-2">ID: ${escapeHtml(m.idCardNo)}</span>` : ''}</button>`).join('') || '<div class="list-group-item small text-muted">No members match.</div>';
    memberList.querySelectorAll('button[data-id]').forEach((b) => {
      b.addEventListener('mousedown', (e) => { e.preventDefault(); chooseMember(b.dataset.id); });
    });
  };

  const openMemberList = (showAll) => {
    const q = (memberInput.value || '').trim().toLowerCase();
    filteredMembers = (!q || showAll) ? members.slice() : members.filter((m) => memberSearchText(m).toLowerCase().includes(q));
    activeIndex = filteredMembers.length ? 0 : -1;
    paintMemberRows();
    memberList.classList.remove('d-none');
    memberInput.setAttribute('aria-expanded', 'true');
  };

  const closeMemberList = () => {
    memberList.classList.add('d-none');
    memberInput.setAttribute('aria-expanded', 'false');
    activeIndex = -1;
  };

  const chooseMember = (id) => {
    const m = members.find((x) => x.id === id) || { id: 'walkin', name: 'Walk-in' };
    selectedMember = m;
    memberIdInput.value = m.id;
    memberInput.value = memberLabel(m);
    closeMemberList();
  };

  chooseMember(selectedMember.id);
  memberInput.addEventListener('focus', () => { openMemberList(true); memberInput.select(); });
  memberInput.addEventListener('click', () => { if (memberList.classList.contains('d-none')) openMemberList(true); });
  memberInput.addEventListener('input', () => openMemberList(false));
  memberInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (memberList.classList.contains('d-none')) openMemberList(true);
      else { activeIndex = Math.min(activeIndex + 1, filteredMembers.length - 1); paintMemberRows(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      paintMemberRows();
    } else if (e.key === 'Enter') {
      if (!memberList.classList.contains('d-none') && filteredMembers[activeIndex]) {
        e.preventDefault();
        chooseMember(filteredMembers[activeIndex].id);
      }
    } else if (e.key === 'Escape') {
      closeMemberList();
    }
  });
  memberInput.addEventListener('blur', () => {
    // Delay so a click on an option still lands.
    setTimeout(() => {
      if (memberList.classList.contains('d-none')) return;
      closeMemberList();
      memberInput.value = memberLabel(selectedMember);
    }, 150);
  });
  const amountInput = container.querySelector('#amount');
  amountInput.addEventListener('input', () => {
    buffer = amountInput.value;
    updateAllocSum();
  });
  const photoInput = container.querySelector('#photo');
  const photoPreview = container.querySelector('#photo-preview');
  const photoPreviewImg = container.querySelector('#photo-preview-img');
  if (photoInput && photoPreview && photoPreviewImg) {
    photoInput.addEventListener('change', async () => {
      const f = photoInput.files && photoInput.files[0];
      photoData = '';
      if (!f) {
        photoPreview.style.display = 'none';
        photoPreviewImg.removeAttribute('src');
        return;
      }
      if (!/^image\//.test(f.type)) {
        alert(i18n.tr('Choose an image file.'));
        photoInput.value = '';
        photoPreview.style.display = 'none';
        photoPreviewImg.removeAttribute('src');
        return;
      }
      try {
        // Shrink the photo here, so the preview shows what will be saved.
        photoData = await compressImageFile(f);
        photoPreviewImg.src = photoData;
        photoPreview.style.display = '';
      } catch (e) {
        alert(i18n.tr('Could not read that image.'));
        photoInput.value = '';
        photoPreview.style.display = 'none';
        photoPreviewImg.removeAttribute('src');
      }
    });
  }
  const dtypeSel = container.querySelector('#dtype');
  const inkindFields = container.querySelector('#inkind-fields');
  if (dtypeSel) dtypeSel.addEventListener('change', () => {
    if (inkindFields) inkindFields.style.display = dtypeSel.value === 'inkind' ? '' : 'none';
  });
  container.querySelectorAll('.quick').forEach((btn) => {
    btn.addEventListener('click', () => {
      const add = parseInt(btn.dataset.amt, 10);
      const cur = paiseFromBuffer(buffer);
      const base = Number.isInteger(cur) ? cur : 0;
      buffer = paiseToBuffer(base + add);
      amountInput.value = buffer;
      updateAllocSum();
    });
  });
  container.querySelectorAll('.num-key').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action === 'clear') {
        buffer = '';
      } else if (action === 'back') {
        buffer = buffer.slice(0, -1);
      } else {
        const key = btn.dataset.key;
        // prevent multiple decimals
        if (key === '.' && buffer.includes('.')) return;
        buffer += key;
      }
      amountInput.value = buffer;
      buffer = amountInput.value;
      updateAllocSum();
    });
  });
  container.querySelector('#donate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitting) return;
    const paise = paiseFromBuffer(buffer);
    const errEl = container.querySelector('#amount-err');
    const input = container.querySelector('#amount');
    if (!isValidAmount(paise)) {
      input.classList.add('is-invalid');
      return;
    }
    input.classList.remove('is-invalid');
    const donationType = container.querySelector('#dtype') ? container.querySelector('#dtype').value : 'cash';
    const item = container.querySelector('#item') ? container.querySelector('#item').value.trim() : '';
    const quantity = container.querySelector('#quantity') ? (parseInt(container.querySelector('#quantity').value, 10) || 1) : 1;
    const memberIdInput2 = container.querySelector('#donor-member-id');
    const memberId = memberIdInput2 ? memberIdInput2.value : 'walkin';
    const member = (await (await import('../data.js')).getMembers()).find((m) => m.id === memberId) || { id: 'walkin', name: 'Walk-in' };
    const donor = member.name || 'Walk-in';
    const purpose = container.querySelector('#purpose').value;
    const mode = container.querySelector('input[name="mode"]:checked').value;
    const note = container.querySelector('#note').value.trim();
    const splitCb2 = container.querySelector('#split-campaigns');
    let campaignId = '';
    let allocations = [];
    if (splitCb2 && splitCb2.checked) {
      const rows = container.querySelectorAll('#alloc-rows .alloc-amt');
      const allocs = [];
      rows.forEach((inp) => {
        const cb = container.querySelector(`#alloc-rows .alloc-check[data-id="${inp.dataset.id}"]`);
        if (cb && cb.checked) {
          const p = paiseFromBuffer(inp.value);
          if (Number.isInteger(p) && p > 0) allocs.push({ campaignId: inp.dataset.id, amount: p });
        }
      });
      allocations = normalizeAllocations(allocs, paise);
      campaignId = allocations.length ? allocations[0].campaignId : '';
    } else {
      campaignId = container.querySelector('#campaign') ? container.querySelector('#campaign').value : '';
      if (campaignId) allocations = [{ campaignId, amount: paise }];
    }
    // photo
    let photo = '';
    const fileInput = container.querySelector('#photo');
    if (fileInput && fileInput.files && fileInput.files[0]) {
      photo = photoData || await compressImageFile(fileInput.files[0]);
    }
    // duplicate detection
    const recent = (await (await import('../data.js')).getDonations()).filter((x) => x.amount === paise && (x.donorName||'').trim().toLowerCase() === donor.toLowerCase() && x.purpose === purpose);
    const tenMin = 10 * 60 * 1000;
    const now = Date.now();
    const dup = recent.find((x) => (now - Date.parse(x.createdAt)) < tenMin);
    if (dup && !confirm(i18n.tr('A similar donation was recorded recently. Save anyway?'))) return;
    if (splitCb2 && splitCb2.checked) {
      const allocSum = allocations.reduce((s, a) => s + (a.amount || 0), 0);
      if (allocSum !== paise && !confirm(i18n.tr('Allocated total does not match donation amount. Save anyway?'))) return;
    }
    if (submitting) return;
    submitting = true;
    const submitBtn = container.querySelector('#donate-form button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    const donation = {
      id: newId(),
      idempotencyKey: submitToken || newId(),
      amount: paise,
      donorName: donor,
      memberId: memberId,
      purpose,
      mode,
      note,
      campaignId,
      allocations,
      branch: container.querySelector('#branch') ? container.querySelector('#branch').value : 'Main',
      photo,
      createdAt: new Date().toISOString(),
      donationType,
      item,
      quantity,
    };
    const recentAll = await getDonations();
    const flags = detectAnomalies(donation, recentAll);
    if (flags.length && !confirm(i18n.tr('Anomaly detected:') + ' ' + flags.join('; ') + ' ' + i18n.tr('Save anyway?'))) return;
    let saved = null;
    try {
      saved = await saveDonation(donation);
      if (saved && !sync.isOnline()) sync.markPending(saved.id);
    } catch (err) {
      console.error(err);
      submitting = false;
      if (submitBtn) submitBtn.disabled = false;
      alert(i18n.tr('Could not save donation:') + ' ' + (err && err.message ? err.message : err));
      return;
    }
    if (saved && saved.id === donation.id && donationType === 'inkind' && item) {
      try { await adjustInventory(item, quantity || 1); } catch (e) { console.error(e); }
    }
    submitting = false;
    submitToken = newId();
    buffer = '';
    photoData = '';
    // confirmation
    window.App && window.App.navigate('#/');
    showToast(i18n.tr('Donation saved'));
  });
}

export function mount() { return null; }

function showToast(msg) {
  let t = document.getElementById('app-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'app-toast';
    t.className = 'position-fixed bottom-0 start-50 translate-middle-x mb-5 p-2';
    t.style.zIndex = '1080';
    document.body.appendChild(t);
  }
  t.innerHTML = `<div class="alert alert-success shadow">${escapeHtml(msg)}</div>`;
  setTimeout(() => { if (t) t.innerHTML = ''; }, 2000);
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }