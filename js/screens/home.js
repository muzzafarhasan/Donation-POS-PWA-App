import { getDonations, getSettings, isBackupStale, getPledges, duePledges, getCampaigns, collectPledge, skipPledge, getMembers, getMembersMap, resolveDonationMember } from '../data.js';
import { formatMoney } from '../format.js';
import * as i18n from '../i18n.js';

export const title = 'Home';

export async function render(container) {
  const rawDonations = await getDonations();
  const members = await getMembers();
  const memberMap = getMembersMap(members);
  const donations = rawDonations.map((d) => ({ ...d, donorName: resolveDonationMember(memberMap, d).name }));
  const settings = await getSettings();
  const pledges = await getPledges();
  const campaigns = await getCampaigns();
  const staleBanner = isBackupStale(settings) && donations.length ? '<div class="alert alert-warning py-2 small">Backup is overdue. <a href="#/settings">Back up now</a>.</div>' : '';
  const today = new Date().toISOString().slice(0, 10);
  const todayDonations = donations.filter((d) => (d.createdAt || '').slice(0, 10) === today);
  const total = todayDonations.reduce((s, d) => s + d.amount, 0);
  const recent = donations.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 5);
  const due = duePledges(pledges);

  container.innerHTML = `
    <div class="container py-3">
      ${staleBanner}
      <div class="row g-3">
        <div class="col-12">
          <div class="card shadow-sm">
            <div class="card-body text-center">
              <div class="text-muted small">Today's total</div>
              <div class="display-5 fw-bold">${formatMoney(total)}</div>
              <div class="text-muted">${todayDonations.length} donation${todayDonations.length === 1 ? '' : 's'}</div>
            </div>
          </div>
        </div>
        <div class="col-12">
          <a href="#/donate" class="btn btn-primary btn-lg w-100">New donation</a>
        </div>
        ${due.length ? `
        <div class="col-12">
          <div class="d-flex justify-content-between align-items-center mb-2"><h2 class="h6 text-muted mb-0">Due pledges (${due.length})</h2><button class="btn btn-sm btn-outline-success" id="collect-all">Collect all due</button></div>
          <ul class="list-group">
            ${due.map((p) => `<li class="list-group-item d-flex justify-content-between align-items-center">
              <div><div class="fw-semibold">${escapeHtml(p.donorName || 'Anonymous')}</div><div class="small text-muted">${escapeHtml(p.purpose || '')} · due ${escapeHtml(p.nextDue || '')} · ${escapeHtml(p.frequency || 'monthly')}</div></div>
              <div class="d-flex align-items-center gap-2"><span class="fw-bold">${formatMoney(p.amount)}</span><button class="btn btn-sm btn-outline-success collect-pledge" data-id="${escapeAttr(p.id)}">Collect</button><button class="btn btn-sm btn-outline-secondary skip-pledge" data-id="${escapeAttr(p.id)}">Skip</button></div>
            </li>`).join('')}
          </ul>
        </div>` : ''}
        ${campaigns.length ? `
        <div class="col-12">
          <h2 class="h6 text-muted mb-2">Campaigns</h2>
          ${campaigns.map((c) => {
            const raised = donations.reduce((s, d) => {
              const allocs = Array.isArray(d.allocations) && d.allocations.length ? d.allocations : (d.campaignId ? [{ campaignId: d.campaignId, amount: d.amount }] : []);
              return s + allocs.filter((a) => a.campaignId === c.id).reduce((x, a) => x + (a.amount || 0), 0);
            }, 0);
            const pct = c.target ? Math.min(100, Math.round(raised / c.target * 100)) : 0;
            return `<div class="card mb-2"><div class="card-body">
              <div class="d-flex justify-content-between"><span class="fw-semibold">${escapeHtml(c.name)}</span><span class="small text-muted">${formatMoney(raised)}${c.target ? ' / ' + formatMoney(c.target) : ''}</span></div>
              ${c.target ? `<div class="progress mt-2" style="height:6px;"><div class="progress-bar" style="width:${pct}%"></div></div>` : ''}
            </div></div>`;
          }).join('')}
        </div>` : ''}
        <div class="col-12">
          <h2 class="h6 text-muted mb-2">Recent donations</h2>
          ${recent.length === 0 ? '<div class="text-muted small">No donations yet.</div>' : ''}
          <ul class="list-group">
            ${recent.map((d) => `
              <li class="list-group-item d-flex justify-content-between align-items-center">
                <div>
                  <div class="fw-semibold">${escapeHtml(d.donorName || 'Anonymous')}</div>
                  <div class="small text-muted">${escapeHtml(d.purpose || '')} · ${escapeHtml(d.mode || '')}</div>
                </div>
                <span class="fw-bold">${formatMoney(d.amount)}</span>
              </li>`).join('')}
          </ul>
        </div>
      </div>
    </div>`;
  // Due pledge reminder
  if (due.length && settings.pledgeReminders && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const key = 'dp_pledge_reminded_' + today;
    if (!localStorage.getItem(key)) {
      try { new Notification('Donation POS', { body: due.length + ' pledge(s) due today' }); localStorage.setItem(key, '1'); } catch (e) {}
    }
  }
  const collectAll = container.querySelector('#collect-all');
  if (collectAll) collectAll.addEventListener('click', async () => {
    for (const p of due) {
      try { await collectPledge(p, p.amount, 'cash'); } catch (e) { console.error(e); }
    }
    window.App && window.App.renderCurrent();
  });
  container.querySelectorAll('.skip-pledge').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pledge = (await getPledges()).find((x) => x.id === btn.dataset.id);
      if (pledge) await skipPledge(pledge);
      window.App && window.App.renderCurrent();
    });
  });
  // wire collect buttons
  container.querySelectorAll('.collect-pledge').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const pledges = await getPledges();
      const pledge = pledges.find((x) => x.id === id);
      if (!pledge) return;
      const amtStr = prompt(i18n.tr('Amount to collect (Rs):'), (pledge.amount / 100).toFixed(2));
      if (amtStr === null) return;
      const amt = Math.round((parseFloat(amtStr) || 0) * 100);
      if (amt <= 0) { alert(i18n.tr('Invalid amount.')); return; }
      const mode = prompt(i18n.tr('Payment mode (cash/easypaisa/cheque):'), 'cash') || 'cash';
      await collectPledge(pledge, amt, mode.trim().toLowerCase());
      alert(i18n.tr('Pledge collected. Next due advanced.'));
      window.App && window.App.renderCurrent();
    });
  });
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }