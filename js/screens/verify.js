import { findDonationByCode, getSettings } from '../data.js';
import { formatMoney } from '../format.js';

export const title = 'Verify receipt';

export async function render(container) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const code = (params.get('code') || '').trim();
  let resultHtml = '';
  if (code) {
    const d = await findDonationByCode(code);
    if (d) {
      resultHtml = `
        <div class="card"><div class="card-body">
          <h2 class="h5 text-success">Verified</h2>
          <table class="table table-sm">
            <tr><th>Donor</th><td>${escapeHtml(d.donorName || 'Anonymous')}</td></tr>
            <tr><th>Amount</th><td>${formatMoney(d.amount)}</td></tr>
            <tr><th>Purpose</th><td>${escapeHtml(d.purpose || '')}</td></tr>
            <tr><th>Date</th><td>${escapeHtml((d.createdAt||'').slice(0,10))}</td></tr>
            <tr><th>Receipt #</th><td>${escapeHtml(d.id)}</td></tr>
          </table>
        </div></div>`;
    } else {
      resultHtml = '<div class="alert alert-danger">No matching receipt found.</div>';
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

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }