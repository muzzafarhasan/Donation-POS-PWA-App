import { getDonations, donorSimilarity, mergeDonors, mergeMembers, donorTier, getSettings, getMembers, getMembersMap, resolveDonationMember } from '../data.js';
import { formatMoney } from '../format.js';
import { aggregateDonors } from '../data.js';
import * as i18n from '../i18n.js';

export const title = 'Donors';

let query = '';
let currentMemberMap = new Map();

export async function render(container) {
  const donationsRaw = await getDonations();
  const members = await getMembers();
  const memberMap = getMembersMap(members);
  currentMemberMap = memberMap;
  const donations = donationsRaw.map((d) => ({ ...d, donorName: resolveDonationMember(memberMap, d).name }));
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
  // dedup suggestions among registered members with similar names
  const memberList = members.filter((m) => m.id !== 'walkin');
  const pairs = [];
  for (let i = 0; i < memberList.length; i++) for (let j = i + 1; j < memberList.length; j++) {
    if (donorSimilarity(memberList[i].name, memberList[j].name) >= 0.5) pairs.push([memberList[i], memberList[j]]);
  }
  const dedupEl = container.querySelector('#dedup');
  if (dedupEl && pairs.length) {
    dedupEl.innerHTML = '<h2 class="h6 text-muted mb-2">Possible duplicate members</h2>' + pairs.map((p) => `
      <div class="card mb-2"><div class="card-body d-flex justify-content-between align-items-center">
        <span>${escapeHtml(p[0].name)} ↔ ${escapeHtml(p[1].name)}</span>
        <button class="btn btn-sm btn-outline-primary merge-member-btn" data-a="${escapeAttr(p[0].id)}" data-b="${escapeAttr(p[1].id)}">Merge</button>
      </div></div>`).join('');
    dedupEl.querySelectorAll('.merge-member-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const a = btn.dataset.a, b = btn.dataset.b;
        const keep = confirm('Keep first member and merge the second into it?') ? a : b;
        const other = keep === a ? b : a;
        const n = await mergeMembers(keep, other);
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
            <div class="mb-2"><strong>${i18n.tr('Total:')}</strong> ${formatMoney(d.total)} &nbsp; <strong>${i18n.tr('Count:')}</strong> ${d.count} &nbsp; <span class="badge bg-secondary">${escapeHtml(donorTier(d.total))}</span></div>
            ${(() => { const m = d.donations && d.donations.length ? resolveDonationMember(currentMemberMap, d.donations[0]) : null; if (!m) return ''; return `<div class="mb-2 small text-muted">Contact: ${escapeHtml(m.contactNo || '—')} · ID card: ${escapeHtml(m.idCardNo || '—')}</div>`; })()}
            <ul class="list-group">
              ${d.donations.slice().sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).map((x)=>`
                <li class="list-group-item d-flex justify-content-between">
                  <span>${escapeHtml(x.purpose||'')} · ${escapeHtml((x.createdAt||'').slice(0,10))}</span>
                  <span class="fw-bold">${formatMoney(x.amount)}</span>
                </li>`).join('')}
            </ul>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline-primary" id="statement-btn">${i18n.tr('Lifetime statement')}</button>
            <button type="button" class="btn btn-outline-secondary" id="cert-btn">${i18n.tr('Tax certificate')}</button>
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">${i18n.tr('Close')}</button>
          </div>
        </div>
      </div>
    </div>`;
  showModal(html);
  setTimeout(() => {
    try { i18n.applyTranslations(document.getElementById('donorModal')); } catch (e) {}
    const btn = document.getElementById('cert-btn');
    if (btn) btn.addEventListener('click', () => printCertificate(d, 'certificate'));
    const st = document.getElementById('statement-btn');
    if (st) st.addEventListener('click', () => printCertificate(d, 'statement'));
  }, 0);
}

async function printCertificate(d, kind) {
  const settings = await getSettings();
  const w = window.open('', '_blank');
  if (!w) return;
  const total = d.total || d.donations.reduce((a, x) => a + x.amount, 0);
  const sorted = d.donations.slice().sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  const rows = sorted.map((x) => `<tr><td>${escapeHtml((x.createdAt||'').slice(0,10))}</td><td>${escapeHtml(x.purpose||'')}</td><td>${escapeHtml(x.mode||'')}</td><td>${escapeHtml((x.id||'').slice(0,8).toUpperCase())}</td><td style="text-align:right">${(x.amount/100).toFixed(2)}</td></tr>`).join('');
  const title = kind === 'certificate' ? 'Tax Exemption Certificate' : 'Lifetime Giving Statement';
  const period = sorted.length ? sorted[0].createdAt.slice(0,10) + ' to ' + sorted[sorted.length-1].createdAt.slice(0,10) : '—';
  w.document.write(`<!DOCTYPE html><html><head><title>${title}</title><style>body{font-family:sans-serif;padding:20px;max-width:760px;margin:0 auto;}table{border-collapse:collapse;width:100%;}td,th{border:1px solid #ccc;padding:6px;}h1{text-align:center;margin-bottom:2px;}.logo{display:block;margin:0 auto 8px;max-width:180px;max-height:90px;object-fit:contain;}.muted{color:#555;font-size:12px;text-align:center;}.sign{margin-top:40px;display:flex;justify-content:space-between;}.sign div{border-top:1px solid #333;width:40%;padding-top:4px;font-size:12px;}@media print{body{padding:0;}}</style></head><body>
    ${settings.receiptLogo ? `<img class="logo" src="${escapeAttr(settings.receiptLogo)}" alt="">` : ''}
    <h1>${escapeHtml(settings.orgName || 'Donation POS')}</h1>
    <div class="muted">${escapeHtml(settings.orgAddress || '')}</div>
    <div class="muted">Reg #: ${escapeHtml(settings.orgRegNo || '—')} · Tax exemption #: ${escapeHtml(settings.taxExemptionNo || '—')}</div>
    <h2 style="text-align:center;font-size:18px;">${title}</h2>
    <p><strong>Donor:</strong> ${escapeHtml(d.name)}</p>
    <p><strong>Period:</strong> ${escapeHtml(period)}</p>
    <p><strong>Total donated:</strong> ${(total/100).toFixed(2)} PKR ${kind === 'certificate' ? '· This certificate confirms the donations listed below were received.' : ''}</p>
    <table><thead><tr><th>Date</th><th>Purpose</th><th>Mode</th><th>Receipt #</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="sign"><div>Authorized signature</div><div>Date</div></div>
    <p class="muted" style="margin-top:20px;">Generated by Donation POS</p></body></html>`);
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