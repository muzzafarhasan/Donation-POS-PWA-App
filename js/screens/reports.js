import { getDonations, getCampaigns } from '../data.js';
import { formatMoney } from '../format.js';

export const title = 'Reports';

let from = '';
let to = '';
let campFilter = '';

export async function render(container) {
  const all = await getDonations();
  const campaigns = await getCampaigns();
  const filtered = all.filter((d) => {
    const date = (d.createdAt || '').slice(0, 10);
    if (from && date < from) return false;
    if (to && date > to) return false;
    if (campFilter) {
      const touches = (Array.isArray(d.allocations) && d.allocations.length)
        ? d.allocations.some((a) => a.campaignId === campFilter)
        : (d.campaignId === campFilter);
      if (!touches) return false;
    }
    return true;
  });
  const grand = filtered.reduce((s, d) => s + d.amount, 0);

  // by day
  const byDay = {};
  for (const d of filtered) {
    const k = (d.createdAt || '').slice(0, 10);
    byDay[k] = (byDay[k] || 0) + d.amount;
  }
  // by month
  const byMonth = {};
  for (const d of filtered) {
    const k = (d.createdAt || '').slice(0, 7);
    byMonth[k] = (byMonth[k] || 0) + d.amount;
  }
  // by purpose
  const byPurpose = {};
  for (const d of filtered) {
    const k = d.purpose || 'Unknown';
    byPurpose[k] = (byPurpose[k] || 0) + d.amount;
  }
  // by mode
  const byMode = {};
  for (const d of filtered) {
    const k = d.mode || 'unknown';
    byMode[k] = (byMode[k] || 0) + d.amount;
  }
  // by campaign
  const byCamp = {};
  for (const d of filtered) {
    const allocs = (Array.isArray(d.allocations) && d.allocations.length)
      ? d.allocations
      : (d.campaignId ? [{ campaignId: d.campaignId, amount: d.amount }] : []);
    if (!allocs.length) {
      const k = 'None';
      byCamp[k] = (byCamp[k] || 0) + d.amount;
    } else {
      for (const a of allocs) {
        const c = campaigns.find((x) => x.id === a.campaignId);
        const k = c ? c.name : (a.campaignId || 'None');
        byCamp[k] = (byCamp[k] || 0) + (a.amount || 0);
      }
    }
  }

  const renderTable = (title, obj) => `
    <div class="card mb-3">
      <div class="card-body">
        <h2 class="h6">${escapeHtml(title)}</h2>
        <table class="table table-sm mb-0">
          <tbody>
            ${Object.keys(obj).sort().reverse().map((k) => `
              <tr><td>${escapeHtml(k)}</td><td class="text-end fw-bold">${formatMoney(obj[k])}</td></tr>`).join('')}
            ${Object.keys(obj).length === 0 ? '<tr><td class="text-muted">No data</td><td></td></tr>' : ''}
          </tbody>
        </table>
      </div>
    </div>`;

  container.innerHTML = `
    <div class="container py-3">
      <div class="row g-2 mb-3">
        <div class="col-6">
          <input type="date" class="form-control" id="from" value="${escapeAttr(from)}">
        </div>
        <div class="col-6">
          <input type="date" class="form-control" id="to" value="${escapeAttr(to)}">
        </div>
        <div class="col-12">
          <select class="form-select" id="camp-filter">
            <option value="">All campaigns</option>
            ${campaigns.map((c) => `<option value="${escapeAttr(c.id)}" ${campFilter === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="alert alert-secondary py-2 d-flex justify-content-between align-items-center">Total in range: <strong>${formatMoney(grand)}</strong> (${filtered.length}) <button class="btn btn-sm btn-outline-secondary" id="print-report">Print</button></div>
      ${renderTable('By day', byDay)}
      ${renderTable('By month', byMonth)}
      ${renderTable('By purpose', byPurpose)}
      ${renderTable('By payment mode', byMode)}
      ${renderTable('By campaign', byCamp)}
    </div>`;
  container.querySelector('#from').addEventListener('change', (e) => { from = e.target.value; rerender(container); });
  container.querySelector('#to').addEventListener('change', (e) => { to = e.target.value; rerender(container); });
  const cf = container.querySelector('#camp-filter');
  if (cf) cf.addEventListener('change', (e) => { campFilter = e.target.value; rerender(container); });
  container.querySelector('#print-report').addEventListener('click', () => window.print());
}

function rerender(container) { render(container); }
function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }