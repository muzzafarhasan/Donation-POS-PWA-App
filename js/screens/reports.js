import { getDonations, getCampaigns, getSettings, getMembers, getMembersMap, resolveDonationMember, can, getExpenses, checkReceiptNumbers } from '../data.js';
import { formatMoney } from '../format.js';

export const title = 'Reports';

let from = '';
let to = '';
let campFilter = '';

export async function render(container) {
  if (!can('reports.view')) {
    container.innerHTML = '<div class="p-3"><div class="alert alert-warning">You do not have permission to view reports.</div></div>';
    return;
  }
  const raw = await getDonations();
  const members = await getMembers();
  const memberMap = getMembersMap(members);
  const all = raw.map((d) => ({ ...d, donorName: resolveDonationMember(memberMap, d).name }));
  const campaigns = await getCampaigns();
  const settings = await getSettings();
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
  const expenses = await getExpenses();
  const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0);
  const expenseAvg = expenses.length ? Math.round(expenseTotal / expenses.length) : 0;

  // Analytics: unique/repeat donors, 14-day trend, campaign ROI
  const donorMap = new Map();
  for (const d of filtered) {
    const k = (d.donorName || '').trim().toLowerCase();
    if (!k) continue;
    donorMap.set(k, (donorMap.get(k) || 0) + 1);
  }
  const uniqueDonors = donorMap.size;
  const repeatDonors = Array.from(donorMap.values()).filter((n) => n >= 2).length;
  const retention = uniqueDonors ? Math.round(repeatDonors / uniqueDonors * 100) : 0;
  const avg = filtered.length ? Math.round(grand / filtered.length) : 0;
  const trend = {};
  for (let i = 13; i >= 0; i--) {
    const day = new Date(); day.setDate(day.getDate() - i);
    trend[day.toISOString().slice(0, 10)] = 0;
  }
  for (const d of filtered) {
    const k = (d.createdAt || '').slice(0, 10);
    if (k in trend) trend[k] += d.amount;
  }
  const trendMax = Math.max(1, ...Object.values(trend));
  const trendBars = Object.keys(trend).map((k) => `<div title="${escapeAttr(k)}" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:70px;"><div style="background:var(--bs-primary);height:${Math.max(2, Math.round(trend[k] / trendMax * 64))}px;border-radius:2px;"></div></div>`).join('');
  const campaignRows = campaigns.map((c) => {
    const raised = filtered.reduce((s, d) => {
      const allocs = (Array.isArray(d.allocations) && d.allocations.length) ? d.allocations : (d.campaignId ? [{ campaignId: d.campaignId, amount: d.amount }] : []);
      return s + allocs.filter((a) => a.campaignId === c.id).reduce((x, a) => x + (a.amount || 0), 0);
    }, 0);
    const pct = c.target ? Math.round(raised / c.target * 100) : 0;
    return `<tr><td>${escapeHtml(c.name)}</td><td class="text-end">${formatMoney(raised)}</td><td class="text-end">${c.target ? formatMoney(c.target) : '—'}</td><td class="text-end">${c.target ? pct + '%' : '—'}</td></tr>`;
  }).join('');

  // Cash in hand by day: cash donations in, expenses out, and the net.
  const cashByDay = {};
  const cashRow = (k) => {
    if (!cashByDay[k]) cashByDay[k] = { in: 0, out: 0 };
    return cashByDay[k];
  };
  for (const d of filtered) {
    const k = (d.createdAt || '').slice(0, 10);
    if (!k) continue;
    if (d.mode === 'cash' && d.amount > 0) cashRow(k).in += d.amount;
  }
  for (const e of expenses) {
    const k = (e.createdAt || '').slice(0, 10);
    if (!k) continue;
    if (from && k < from) continue;
    if (to && k > to) continue;
    cashRow(k).out += Number.isInteger(e.amount) ? e.amount : 0;
  }
  const cashDays = Object.keys(cashByDay).sort().reverse();
  const cashTotals = cashDays.reduce((t, k) => ({ in: t.in + cashByDay[k].in, out: t.out + cashByDay[k].out }), { in: 0, out: 0 });
  const receiptCheck = checkReceiptNumbers(filtered);
  const numList = (arr) => arr.slice(0, 10).map((n) => 'R-' + String(n).padStart(6, '0')).join(', ') + (arr.length > 10 ? ' …' : '');
  const receiptNote = receiptCheck.ok
    ? `<div class="small text-success">Receipt numbers 1 to ${receiptCheck.max}, with no gap and no repeat (${receiptCheck.count} receipts).</div>`
    : `<div class="alert alert-warning py-2 small mb-0">
        ${receiptCheck.duplicates.length ? `<div><strong>Repeat numbers:</strong> ${escapeHtml(numList(receiptCheck.duplicates))}</div>` : ''}
        ${receiptCheck.gaps.length ? `<div><strong>Missing numbers:</strong> ${escapeHtml(numList(receiptCheck.gaps))}</div>` : ''}
        ${receiptCheck.missing ? `<div><strong>${receiptCheck.missing} receipt(s) have no number.</strong></div>` : ''}
      </div>`;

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
  // by member type (Walk-in vs registered)
  const byMemberType = {};
  for (const d of filtered) {
    const m = resolveDonationMember(memberMap, d);
    const k = (m && m.id === 'walkin') ? 'Walk-in' : 'Registered';
    byMemberType[k] = (byMemberType[k] || 0) + d.amount;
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
      <div class="print-header">
        ${settings.receiptLogo ? `<img src="${escapeAttr(settings.receiptLogo)}" alt="">` : ''}
        <div class="print-org">${escapeHtml(settings.orgName || 'Donation POS')}</div>
        <div class="print-sub">Donations report${from || to ? ` · ${escapeHtml(from || '…')} to ${escapeHtml(to || '…')}` : ''}</div>
      </div>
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
      <div class="alert alert-secondary py-2 d-flex justify-content-between align-items-center gap-2">Total in range: <strong>${formatMoney(grand)}</strong> (${filtered.length})
        <span class="d-flex gap-2">
          <button class="btn btn-sm btn-outline-secondary" id="export-csv" type="button">Export CSV</button>
          <button class="btn btn-sm btn-outline-secondary" id="print-report" type="button">Print</button>
        </span>
      </div>
      <div class="row g-2 mb-3">
        <div class="col-6 col-md-3"><div class="card"><div class="card-body py-2"><div class="small text-muted">Total</div><div class="fw-bold">${formatMoney(grand)}</div></div></div></div>
        <div class="col-6 col-md-3"><div class="card"><div class="card-body py-2"><div class="small text-muted">Average gift</div><div class="fw-bold">${formatMoney(avg)}</div></div></div></div>
        <div class="col-6 col-md-3"><div class="card"><div class="card-body py-2"><div class="small text-muted">Unique donors</div><div class="fw-bold">${uniqueDonors}</div></div></div></div>
        <div class="col-6 col-md-3"><div class="card"><div class="card-body py-2"><div class="small text-muted">Repeat donor rate</div><div class="fw-bold">${retention}%</div></div></div></div>
      </div>
      <div class="col-6 col-md-3"><div class="card"><div class="card-body py-2"><div class="small text-muted">Expense total</div><div class="fw-bold">${formatMoney(expenseTotal)}</div></div></div></div>
      <div class="col-6 col-md-3"><div class="card"><div class="card-body py-2"><div class="small text-muted">Avg expense</div><div class="fw-bold">${formatMoney(expenseAvg)}</div></div></div></div>
      </div>
      <div class="card mb-3"><div class="card-body">
        <h2 class="h6">14-day trend</h2>"
  
        <div style="display:flex;gap:3px;align-items:flex-end;">${trendBars}</div>
        <div class="d-flex justify-content-between small text-muted mt-1"><span>${escapeHtml(Object.keys(trend)[0] || '')}</span><span>${escapeHtml(Object.keys(trend)[Object.keys(trend).length - 1] || '')}</span></div>
      </div></div>
      <div class="card mb-3"><div class="card-body">
        <h2 class="h6">Campaign performance / ROI</h2>
        <table class="table table-sm mb-0"><thead><tr><th>Campaign</th><th class="text-end">Raised</th><th class="text-end">Target</th><th class="text-end">%</th></tr></thead><tbody>${campaignRows || '<tr><td class="text-muted" colspan="4">No campaigns</td></tr>'}</tbody></table>
      </div></div>
      <div class="card mb-3"><div class="card-body">
        <h2 class="h6">Cash in hand by day</h2>
        <div class="small text-muted mb-2">Cash donations in, expenses out. Other payment modes are not counted.</div>
        <table class="table table-sm mb-0">
          <thead><tr><th>Day</th><th class="text-end">Cash in</th><th class="text-end">Cash out</th><th class="text-end">Net</th></tr></thead>
          <tbody>
            ${cashDays.length ? cashDays.map((k) => `<tr><td>${escapeHtml(k)}</td><td class="text-end">${formatMoney(cashByDay[k].in)}</td><td class="text-end">${formatMoney(cashByDay[k].out)}</td><td class="text-end fw-bold">${formatMoney(cashByDay[k].in - cashByDay[k].out)}</td></tr>`).join('')
              : '<tr><td class="text-muted" colspan="4">No data</td></tr>'}
          </tbody>
          ${cashDays.length ? `<tfoot><tr><th>Total</th><th class="text-end">${formatMoney(cashTotals.in)}</th><th class="text-end">${formatMoney(cashTotals.out)}</th><th class="text-end">${formatMoney(cashTotals.in - cashTotals.out)}</th></tr></tfoot>` : ''}
        </table>
      </div></div>
      <div class="card mb-3"><div class="card-body">
        <h2 class="h6">Receipt numbers</h2>
        ${receiptNote}
      </div></div>
      ${renderTable('By day', byDay)}
      ${renderTable('By month', byMonth)}
      ${renderTable('By purpose', byPurpose)}
      ${renderTable('By payment mode', byMode)}
      ${renderTable('By member type', byMemberType)}
      ${renderTable('By campaign', byCamp)}
    </div>`;
  container.querySelector('#from').addEventListener('change', (e) => { from = e.target.value; rerender(container); });
  container.querySelector('#to').addEventListener('change', (e) => { to = e.target.value; rerender(container); });
  const cf = container.querySelector('#camp-filter');
  if (cf) cf.addEventListener('change', (e) => { campFilter = e.target.value; rerender(container); });
  container.querySelector('#print-report').addEventListener('click', () => window.print());
  const csvBtn = container.querySelector('#export-csv');
  if (csvBtn) csvBtn.addEventListener('click', () => exportCsv(filtered, campaigns, settings));
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// Downloads the rows on the screen as a CSV file. Amounts are in rupees, as
// most bookkeeping software expects.
function exportCsv(donations, campaigns, settings) {
  const campName = (id) => {
    const c = campaigns.find((x) => x.id === id);
    return c ? c.name : id || '';
  };
  const head = ['Receipt No', 'Date', 'Donor', 'Member ID', 'Amount (Rs)', 'Mode', 'Purpose', 'Campaign', 'Branch', 'Note'];
  const lines = [head.map(csvCell).join(',')];
  const rows = donations.slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  for (const d of rows) {
    const allocs = (Array.isArray(d.allocations) && d.allocations.length)
      ? d.allocations
      : (d.campaignId ? [{ campaignId: d.campaignId }] : []);
    const camps = allocs.map((a) => campName(a.campaignId)).filter(Boolean).join(' + ');
    lines.push([
      d.receiptNo ? 'R-' + String(d.receiptNo).padStart(6, '0') : d.id,
      (d.createdAt || '').slice(0, 10),
      d.donorName || '',
      d.memberId || '',
      ((Number.isInteger(d.amount) ? d.amount : 0) / 100).toFixed(2),
      d.mode || '',
      d.purpose || '',
      camps,
      d.branch || '',
      d.note || '',
    ].map(csvCell).join(','));
  }
  const org = (settings && settings.orgName) || 'donation-pos';
  const day = new Date().toISOString().slice(0, 10);
  const name = (String(org).replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'donation-pos') + '-donations-' + day + '.csv';
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function rerender(container) { render(container); }
function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }