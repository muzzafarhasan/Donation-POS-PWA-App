import { getDonations, donorSimilarity, mergeDonors, donorTier } from '../data.js';
import { formatMoney } from '../format.js';
import { aggregateDonors } from '../data.js';
import * as i18n from '../i18n.js';

export const title = 'Donors';

let query = '';

export async function render(container) {
  const donations = await getDonations();
  const donors = aggregateDonors(donations, query);
  container.innerHTML = `
    <div class="container py-3">
      <input type="search" class="form-control mb-3" id="donor-search" placeholder="Search donors" value="${escapeAttr(query)}">
      ${donors.length === 0 ? '<div class="text-muted">No donors found.</div>' : ''}
      <ul class="list-group">
        ${donors.map((d) => `
          <li class="list-group-item d-flex justify-content-between align-items-center donor-row" data-key="${escapeAttr(d.key)}" style="cursor:pointer;">
            <div>
              <div class="fw-semibold">${escapeHtml(d.name)}</div>
              <div class="small text-muted">${d.count} donation${d.count===1?'':'s'}</div>
            </div>
            <div class="fw-bold">${formatMoney(d.total)}</div>
          </li>`).join('')}
      </ul>
      <div class="mt-3" id="dedup"></div>
    </div>`;
  // dedup suggestions
  const names = Array.from(new Set(donations.map((d) => (d.donorName || '').trim()).filter(Boolean)));
  const pairs = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    if (donorSimilarity(names[i], names[j]) >= 0.5) pairs.push([names[i], names[j]]);
  }
  const dedupEl = container.querySelector('#dedup');
  if (dedupEl && pairs.length) {
    dedupEl.innerHTML = '<h2 class="h6 text-muted mb-2">Possible duplicate donors</h2>' + pairs.map((p) => `
      <div class="card mb-2"><div class="card-body d-flex justify-content-between align-items-center">
        <span>${escapeHtml(p[0])} ↔ ${escapeHtml(p[1])}</span>
        <button class="btn btn-sm btn-outline-primary merge-btn" data-a="${escapeAttr(p[0])}" data-b="${escapeAttr(p[1])}">Merge</button>
      </div></div>`).join('');
    dedupEl.querySelectorAll('.merge-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const a = btn.dataset.a, b = btn.dataset.b;
        const keep = prompt(i18n.tr('Keep which name?'), a);
        if (!keep) return;
        const other = keep === a ? b : a;
        const n = await mergeDonors(keep, other);
        alert(i18n.tr('Merged') + ' ' + n + ' ' + i18n.tr('records.'));
        render(container);
      });
    });
  }
  const donorMap = new Map(donors.map((d) => [d.key, d]));
  container.querySelectorAll('.donor-row').forEach((row) => {
    row.addEventListener('click', () => showDonor(donorMap.get(row.dataset.key)));
  });
  const searchInput = container.querySelector('#donor-search');
  searchInput.addEventListener('input', (e) => { query = e.target.value; render(container); });
}

function showDonor(d) {
  if (!d) return;
  const html = `
    <div class="modal fade" id="donorModal" tabindex="-1">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">${escapeHtml(d.name)}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="mb-2"><strong>Total:</strong> ${formatMoney(d.total)} &nbsp; <strong>Count:</strong> ${d.count} &nbsp; <span class="badge bg-secondary">${escapeHtml(donorTier(d.total))}</span></div>
            <ul class="list-group">
              ${d.donations.slice().sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).map((x)=>`
                <li class="list-group-item d-flex justify-content-between">
                  <span>${escapeHtml(x.purpose||'')} · ${escapeHtml((x.createdAt||'').slice(0,10))}</span>
                  <span class="fw-bold">${formatMoney(x.amount)}</span>
                </li>`).join('')}
            </ul>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-secondary" id="cert-btn">Tax certificate</button>
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
          </div>
        </div>
      </div>
    </div>`;
  showModal(html);
  setTimeout(() => {
    const btn = document.getElementById('cert-btn');
    if (btn) btn.addEventListener('click', () => printCertificate(d));
  }, 0);
}

function printCertificate(d) {
  const settings = window.App && window.App.data ? null : null;
  const w = window.open('', '_blank');
  if (!w) return;
  const total = d.total || d.donations.reduce((a, x) => a + x.amount, 0);
  const rows = d.donations.slice().sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')).map((x) => `<tr><td>${escapeHtml((x.createdAt||'').slice(0,10))}</td><td>${escapeHtml(x.purpose||'')}</td><td>${escapeHtml(x.mode||'')}</td><td style="text-align:right">${(x.amount/100).toFixed(2)}</td></tr>`).join('');
  w.document.write(`<!DOCTYPE html><html><head><title>Donation Certificate</title><style>body{font-family:sans-serif;padding:20px;max-width:700px;margin:0 auto;}table{border-collapse:collapse;width:100%;}td,th{border:1px solid #ccc;padding:6px;}h1{text-align:center;}@media print{body{padding:0;}}</style></head><body><h1>Donation Certificate</h1><p><strong>Donor:</strong> ${escapeHtml(d.name)}</p><p><strong>Total donated:</strong> ${(total/100).toFixed(2)} PKR</p><table><thead><tr><th>Date</th><th>Purpose</th><th>Mode</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p class="small">Generated by Donation POS</p></body></html>`);
  w.document.close(); w.focus(); w.print();
}

function showModal(html) {
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === 'function' && active.closest && active.closest('.modal')) active.blur();
  document.querySelectorAll('.modal').forEach((m) => { try { m.setAttribute('inert', ''); } catch (e) {} m.remove(); });
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  document.body.appendChild(wrap.firstElementChild);
  const el = document.getElementById(html.match(/id="([^"]+)"/)[1]);
  const modal = new bootstrap.Modal(el);
  el.addEventListener('hide.bs.modal', () => {
    const a = document.activeElement;
    if (a && el.contains(a) && typeof a.blur === 'function') a.blur();
  });
  modal.show();
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }