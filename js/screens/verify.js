import { findDonationByCode, getMembers, getMembersMap, resolveDonationMember } from '../data.js';
import { formatMoney } from '../format.js';

export const title = 'Verify receipt';

export async function render(container) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const code = (params.get('code') || '').trim();
  const payload = decodePayload(params.get('p') || '');
  let resultHtml = '';
  if (code) {
    const local = await findDonationByCode(code);
    const verified = payload ? await verifyPayload(payload) : null;
    const d = local || (verified && verified.ok ? verified.data : null);
    let memberInfo = '';
    if (d) {
      try {
        const ms = await getMembers();
        const mm = getMembersMap(ms);
        const m = resolveDonationMember(mm, d);
        memberInfo = `<tr><th>Contact no</th><td>${escapeHtml(m.contactNo || '—')}</td></tr><tr><th>ID card no</th><td>${escapeHtml(m.idCardNo || '—')}</td></tr>`;
      } catch (e) { memberInfo = ''; }
    }
    if (d) {
      const offline = !local && verified && verified.ok;
      resultHtml = `
        <div class="card"><div class="card-body">
          <h2 class="h5 text-success">Verified${offline ? ' <span class="badge bg-success">offline signature</span>' : ''}</h2>
          <table class="table table-sm">
            <tr><th>Donor</th><td>${escapeHtml(d.donorName || 'Anonymous')}</td></tr>
            ${memberInfo}
            <tr><th>Amount</th><td>${formatMoney(d.amount)}</td></tr>
            <tr><th>Purpose</th><td>${escapeHtml(d.purpose || '')}</td></tr>
            <tr><th>Date</th><td>${escapeHtml((d.createdAt||'').slice(0,10))}</td></tr>
            <tr><th>Receipt #</th><td>${escapeHtml(d.id)}</td></tr>
          </table>
          <div class="small text-muted">${offline ? 'Verified from the signed data embedded in the QR code; the local ledger does not need this record.' : 'Matched against the local donation ledger.'}</div>
        </div></div>`;
    } else {
      resultHtml = '<div class="alert alert-danger">No matching receipt found or the signature is invalid.</div>';
    }
  }
  container.innerHTML = `
    <div class="container py-3">
      <h1 class="h4 mb-3">Verify receipt</h1>
      <form id="verify-form" class="mb-3">
        <div class="input-group">
          <input type="text" class="form-control" id="verify-code" placeholder="Enter verify code" value="${escapeAttr(code)}">
          <button class="btn btn-primary" type="submit">Check</button>
        </div>
      </form>
      ${resultHtml}
    </div>`;
  container.querySelector('#verify-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = container.querySelector('#verify-code').value.trim();
    location.hash = '#/verify?code=' + encodeURIComponent(c);
  });
}

function decodePayload(s) {
  if (!s) return null;
  try {
    const b = s.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(b))));
  } catch (e) { return null; }
}

async function verifyPayload(p) {
  if (!p || typeof p !== 'object' || !p.id || !p.chainHash) return { ok: false };
  const h = await sha256Hex(JSON.stringify({
    prev: p.chainPrev || '', id: p.id, amount: p.amount, donor: p.donorName || '',
    purpose: p.purpose || '', mode: p.mode || '', createdAt: p.createdAt || '',
    campaignId: p.campaignId || '', donationType: p.donationType || 'cash', item: p.item || '',
  }));
  return { ok: h === p.chainHash, data: p };
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
