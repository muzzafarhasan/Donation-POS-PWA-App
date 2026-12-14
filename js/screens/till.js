import { getDonations, getSettings, updateSettings, saveClose, getCloses, getRoles, verifyRolePin, roleHasPermission, DENOMS, denomTotal } from '../data.js';
import { formatMoney, paiseFromBuffer, paiseToBuffer } from '../format.js';
import { compressImageFile } from '../image.js';
import * as i18n from '../i18n.js';

export const title = 'Till';

let countedBuffer = '';

export async function render(container) {
  const donations = await getDonations();
  const settings = await getSettings();
  const today = new Date().toISOString().slice(0, 10);
  const todayDonations = donations.filter((d) => (d.createdAt || '').slice(0, 10) === today);
  const byMode = { cash: 0, easypaisa: 0, cheque: 0 };
  for (const d of todayDonations) {
    if (byMode[d.mode] != null) byMode[d.mode] += d.amount;
    else byMode[d.mode] = (byMode[d.mode] || 0) + d.amount;
  }
  const expectedCash = (settings.openingFloat || 0) + (byMode.cash || 0);
  const counted = paiseFromBuffer(countedBuffer) || 0;
  const diff = counted - expectedCash;

  container.innerHTML = `
    <div class="container py-3">
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6">Opening float</h2>
          <div class="input-group">
                         <span class="input-group-text">Rs</span>
            <input type="text" inputmode="decimal" class="form-control" id="float" value="${escapeAttr(paiseToBuffer(settings.openingFloat || 0))}">
            <button class="btn btn-outline-primary" id="save-float" type="button">Save</button>
          </div>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6">Totals today (${today})</h2>
          <ul class="list-group list-group-flush">
            <li class="list-group-item d-flex justify-content-between"><span>Cash</span><span class="fw-bold">${formatMoney(byMode.cash)}</span></li>
                         <li class="list-group-item d-flex justify-content-between"><span>EasyPaisa</span><span class="fw-bold">${formatMoney(byMode.easypaisa)}</span></li>
            <li class="list-group-item d-flex justify-content-between"><span>Cheque</span><span class="fw-bold">${formatMoney(byMode.cheque)}</span></li>
            <li class="list-group-item d-flex justify-content-between"><span>Total</span><span class="fw-bold">${formatMoney(todayDonations.reduce((s,d)=>s+d.amount,0))}</span></li>
          </ul>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6">Day close</h2>
          <div class="mb-2">Expected cash: <strong>${formatMoney(expectedCash)}</strong></div>
          <label for="counted" class="form-label">Counted cash</label>
          <input type="text" inputmode="decimal" class="form-control" id="counted" value="${escapeAttr(countedBuffer)}">
          <div class="mt-2">Difference: <strong id="diff" class="${diff===0?'text-success':(diff>0?'text-primary':'text-danger')}">${formatMoney(diff)}</strong></div>
          <div class="d-flex align-items-baseline justify-content-between mt-3 mb-1">
            <h6 class="mb-0">Cash denominations</h6>
            <span class="small text-muted">${i18n.tr('Notes / coins')}</span>
          </div>
          <p class="small text-muted mb-2">${i18n.tr('Enter the number of notes or coins for each value.')}</p>
          <div class="denom-grid">
            ${DENOMS.map((d) => `
              <label class="denom-card" for="denom-${d}">
                <span class="denom-card__value">${denomLabel(d)}</span>
                <input type="number" min="0" step="1" inputmode="numeric" class="form-control denom" id="denom-${d}" data-denom="${d}" value="" placeholder="0" aria-label="${escapeAttr(i18n.tr('Count of') + ' ' + denomLabel(d))}">
                <span class="denom-card__subtotal" data-denom-subtotal="${d}"></span>
              </label>`).join('')}
          </div>
          <div class="denom-total-row mt-2">
            <span class="small text-muted">${i18n.tr('Denomination total')}</span>
            <strong id="denom-total">${formatMoney(0)}</strong>
          </div>
          <div class="mt-2"><input type="file" accept="image/*" class="form-control form-control-sm" id="close-photo"></div>
          <button class="btn btn-outline-primary mt-3" id="close-day" type="button">Close day (requires 2nd approval)</button>
        </div>
      </div>
    </div>`;
  container.querySelector('#save-float').addEventListener('click', async () => {
    const val = paiseFromBuffer(container.querySelector('#float').value);
    if (!Number.isInteger(val) || val < 0) return;
    await updateSettings({ openingFloat: val });
  });
  const countedInput = container.querySelector('#counted');
  countedInput.addEventListener('input', (e) => {
    countedBuffer = e.target.value;
    const counted = paiseFromBuffer(countedBuffer) || 0;
    const diff = counted - expectedCash;
    const diffEl = container.querySelector('#diff');
    if (diffEl) diffEl.textContent = formatMoney(diff);
  });
  // denom total
  const updateDenom = () => {
    const counts = {};
    container.querySelectorAll('.denom').forEach((inp) => { counts[inp.dataset.denom] = Math.max(0, parseInt(inp.value, 10) || 0); });
    const total = denomTotal(counts);
    container.querySelectorAll('[data-denom-subtotal]').forEach((el) => {
      const d = parseInt(el.dataset.denomSubtotal, 10);
      el.textContent = counts[d] ? '+ ' + denomLabel(d * counts[d]) : '';
    });
    const el = container.querySelector('#denom-total');
    if (el) el.textContent = formatMoney(total);
    // sync counted buffer
    countedBuffer = paiseToBuffer(total);
    if (countedInput) countedInput.value = countedBuffer;
  };
  container.querySelectorAll('.denom').forEach((inp) => inp.addEventListener('input', updateDenom));
  // close day
  const closeBtn = container.querySelector('#close-day');
  if (closeBtn) {
    closeBtn.addEventListener('click', async () => {
      const roles = await getRoles();
      const approvers = roles.filter((r) => roleHasPermission(r.role, 'till.approve'));
      if (approvers.length === 0) { alert(i18n.tr('No approver roles configured. Set up roles in Settings first.')); return; }
      const name = prompt(i18n.tr('Approver name:'));
      if (!name) return;
      const pin = prompt(i18n.tr('Approver PIN:'));
      if (!pin) return;
      const ok = await verifyRolePin(name, pin);
      if (!ok) { alert(i18n.tr('Invalid approver PIN.')); return; }
      const counted = paiseFromBuffer(countedBuffer) || 0;
      const diff = counted - expectedCash;
      let photo = '';
      const f = container.querySelector('#close-photo');
      if (f && f.files && f.files[0]) {
        // Shrink the photo before saving it.
        try { photo = await compressImageFile(f.files[0]); } catch (e) { photo = ''; }
      }
      await saveClose({
        id: newId(),
        date: today,
        expectedCash,
        countedCash: counted,
        variance: diff,
        approvedBy: name,
        photo,
        createdAt: new Date().toISOString(),
      });
      alert(i18n.tr('Day closed. Variance:') + ' ' + formatMoney(diff));
    });
  }
}

function denomLabel(paise) {
  if (paise < 100) return 'Rs ' + (paise / 100).toFixed(2);
  return 'Rs ' + (paise / 100).toLocaleString('en-PK');
}

function newId() { return (crypto && crypto.randomUUID) ? crypto.randomUUID() : 'c_' + Date.now(); }

function rerender(container) { render(container); }

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }