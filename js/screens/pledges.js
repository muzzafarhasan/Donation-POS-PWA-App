import { getPledges, savePledge, deletePledge, collectPledge, skipPledge, togglePledge, can } from '../data.js';
import { formatMoney } from '../format.js';
import * as i18n from '../i18n.js';

export const title = 'Pledges';

export async function render(container) {
  if (!can('settings.access')) {
    container.innerHTML = '<div class="p-3"><div class="alert alert-warning">You do not have permission to manage pledges.</div></div>';
    return;
  }
  container.innerHTML = `
    <div class="container py-3">
      <h2 class="h5 mb-3">Recurring pledges</h2>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">All pledges</h3>
          <div id="pledges-list"></div>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">Add pledge</h3>
          <div class="row g-2 mb-2">
            <div class="col-6"><input type="text" class="form-control" id="pl-donor" placeholder="Donor"></div>
            <div class="col-6"><input type="number" step="0.01" class="form-control" id="pl-amount" placeholder="Amount (Rs)"></div>
            <div class="col-6"><input type="text" class="form-control" id="pl-purpose" placeholder="Purpose"></div>
            <div class="col-6"><input type="date" class="form-control" id="pl-due" placeholder="Next due"></div>
            <div class="col-12"><select class="form-select" id="pl-freq"><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></div>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="pl-add" type="button">Add pledge</button>
        </div>
      </div>
    </div>`;

  const renderPledges = async () => {
    const list = await getPledges();
    const el = container.querySelector('#pledges-list');
    if (!el) return;
    el.innerHTML = list.map((p) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(p.donorName)} — ${formatMoney(p.amount)} (due ${escapeHtml(p.nextDue || '')}, ${escapeHtml(p.frequency || 'monthly')})${p.active === false ? ' · paused' : ''}</span><span><button class="btn btn-sm btn-outline-success collect-pl me-1" data-id="${escapeAttr(p.id)}">Collect</button><button class="btn btn-sm btn-outline-secondary skip-pl me-1" data-id="${escapeAttr(p.id)}">Skip</button><button class="btn btn-sm btn-outline-secondary toggle-pl me-1" data-id="${escapeAttr(p.id)}">${p.active === false ? 'Resume' : 'Pause'}</button><button class="btn btn-sm btn-outline-danger del-pl" data-id="${escapeAttr(p.id)}">x</button></span></div>`).join('') || '<div class="text-muted small">No pledges.</div>';
    el.querySelectorAll('.del-pl').forEach((b) => b.addEventListener('click', async () => { await deletePledge(b.dataset.id); renderPledges(); }));
    el.querySelectorAll('.skip-pl').forEach((b) => b.addEventListener('click', async () => { const p = (await getPledges()).find((x) => x.id === b.dataset.id); if (p) await skipPledge(p); await renderPledges(); }));
    el.querySelectorAll('.toggle-pl').forEach((b) => b.addEventListener('click', async () => { const p = (await getPledges()).find((x) => x.id === b.dataset.id); if (p) await togglePledge(p); await renderPledges(); }));
    el.querySelectorAll('.collect-pl').forEach((b) => b.addEventListener('click', async () => {
      const pledge = (await getPledges()).find((x) => x.id === b.dataset.id);
      if (!pledge) return;
      const amtStr = prompt(i18n.tr('Amount to collect (Rs):'), (pledge.amount / 100).toFixed(2));
      if (amtStr === null) return;
      const amt = Math.round((parseFloat(amtStr) || 0) * 100);
      if (amt <= 0) { alert(i18n.tr('Invalid amount.')); return; }
      const mode = prompt(i18n.tr('Payment mode (cash/easypaisa/cheque):'), 'cash') || 'cash';
      await collectPledge(pledge, amt, mode.trim().toLowerCase());
      alert(i18n.tr('Pledge collected. Next due advanced.'));
      await renderPledges();
    }));
  };
  await renderPledges();
  container.querySelector('#pl-add').addEventListener('click', async () => {
    const donor = container.querySelector('#pl-donor').value.trim();
    const amount = Math.round((parseFloat(container.querySelector('#pl-amount').value) || 0) * 100);
    if (!donor || amount <= 0) return;
    const freqEl = container.querySelector('#pl-freq');
    await savePledge({ id: 'pl-' + Date.now(), donorName: donor, amount, purpose: container.querySelector('#pl-purpose').value.trim() || 'General', nextDue: container.querySelector('#pl-due').value || new Date().toISOString().slice(0,10), active: true, frequency: freqEl ? freqEl.value : 'monthly' });
    container.querySelector('#pl-donor').value = '';
    container.querySelector('#pl-amount').value = '';
    renderPledges();
  });
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
