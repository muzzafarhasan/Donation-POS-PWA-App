import { getSettings, saveDonation, newId, getCampaigns, detectAnomalies, getDonations, getBranches, adjustInventory, normalizeAllocations } from '../data.js';
import { formatMoney, paiseFromBuffer, paiseToBuffer, isValidAmount } from '../format.js';
import * as i18n from '../i18n.js';

export const title = 'New donation';

let buffer = '';

export async function render(container) {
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
        <div class="mb-2">
          <button type="button" class="btn btn-outline-secondary btn-sm" id="voice-btn">🎤 Voice amount <span class="badge bg-secondary ms-1">Experimental</span></button>
          <div class="small text-muted mb-2">Experimental: uses browser speech recognition; may not be available on all devices.</div>
        </div>
        <div class="mb-3">
          <label for="donor" class="form-label">Donor name (optional)</label>
          <input type="text" class="form-control" id="donor" autocomplete="name">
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
                     <label for="photo" class="form-label">Photo of receipt/slip (optional)</label>
          <input type="file" accept="image/*" capture="environment" class="form-control" id="photo">
          <button type="button" class="btn btn-outline-secondary btn-sm mt-1" id="ocr-btn">OCR amount from photo <span class="badge bg-warning text-dark">Experimental</span></button>
        </div>
        <div class="mb-3">
          <label class="form-label">Payment mode</label>
          <div class="d-flex gap-3">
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
      <div class="d-flex align-items-center gap-2 mb-1">
        <input type="checkbox" class="form-check-input alloc-check" data-id="${escapeAttr(c.id)}" id="alloc-${escapeAttr(c.id)}">
        <label class="form-check-label small flex-grow-1" for="alloc-${escapeAttr(c.id)}">${escapeHtml(c.name)}</label>
        <input type="text" inputmode="decimal" class="form-control form-control-sm alloc-amt" data-id="${escapeAttr(c.id)}" style="width:120px;" placeholder="0.00" disabled>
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
  // update total display when amount changes
  const amountInput2 = container.querySelector('#amount');
  if (amountInput2) amountInput2.addEventListener('input', () => { buffer = amountInput2.value; updateAllocSum(); });
  const branches = await getBranches();
  const branchSel = container.querySelector('#branch');
  if (branchSel) {
    branchSel.innerHTML = branches.map((b) => `<option value="${escapeAttr(b)}">${escapeHtml(b)}</option>`).join('');
  }
  const amountInput = container.querySelector('#amount');
  amountInput.addEventListener('input', (e) => {
    buffer = e.target.value;
  });
  const dtypeSel = container.querySelector('#dtype');
  const inkindFields = container.querySelector('#inkind-fields');
  if (dtypeSel) dtypeSel.addEventListener('change', () => {
    if (inkindFields) inkindFields.style.display = dtypeSel.value === 'inkind' ? '' : 'none';
  });
  const voiceBtn = container.querySelector('#voice-btn');
  if (voiceBtn) {
    voiceBtn.addEventListener('click', () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { alert(i18n.tr('Speech recognition not supported')); return; }
      const rec = new SR();
      rec.lang = 'en-PK';
      rec.onresult = (ev) => {
        const t = ev.results[0][0].transcript;
        const m = t.match(/[\d.,]+/);
        if (m) { buffer = m[0]; amountInput.value = buffer; }
      };
      rec.start();
    });
  }
  const ocrBtn = container.querySelector('#ocr-btn');
  if (ocrBtn) {
    ocrBtn.addEventListener('click', async () => {
      const fileInput = container.querySelector('#photo');
      if (!fileInput || !fileInput.files || !fileInput.files[0]) { alert(i18n.tr('Select a photo first.')); return; }
      ocrBtn.disabled = true;
      ocrBtn.textContent = i18n.tr('OCR...');
      try {
        if (!window.Tesseract) {
          await new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
            s.onload = res; s.onerror = rej;
            document.head.appendChild(s);
          });
        }
        const { data } = await window.Tesseract.recognize(fileInput.files[0], 'eng');
        const m = (data && data.text || '').match(/[\d.,]+/);
        if (m) { buffer = m[0]; amountInput.value = buffer; }
        else alert(i18n.tr('No number found.'));
      } catch (e) { alert(i18n.tr('OCR failed') + ': ' + (e && e.message ? e.message : e)); }
      finally { ocrBtn.disabled = false; ocrBtn.textContent = i18n.tr('OCR amount from photo'); }
    });
  }
  container.querySelectorAll('.quick').forEach((btn) => {
    btn.addEventListener('click', () => {
      const add = parseInt(btn.dataset.amt, 10);
      const cur = paiseFromBuffer(buffer);
      const base = Number.isInteger(cur) ? cur : 0;
      buffer = paiseToBuffer(base + add);
      amountInput.value = buffer;
    });
  });
  container.querySelector('#donate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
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
    const donor = container.querySelector('#donor').value.trim();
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
      photo = await fileToDataUrl(fileInput.files[0]);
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
    const donation = {
      id: newId(),
      amount: paise,
      donorName: donor,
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
    await saveDonation(donation);
    if (donationType === 'inkind' && item) {
      try { await adjustInventory(item, quantity || 1); } catch (e) { console.error(e); }
    }
    buffer = '';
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
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }