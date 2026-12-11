import { getCampaigns, saveCampaign, deleteCampaign, can } from '../data.js';
import { formatMoney } from '../format.js';

export const title = 'Campaigns';

export async function render(container) {
  if (!can('settings.access')) {
    container.innerHTML = '<div class="p-3"><div class="alert alert-warning">You do not have permission to manage campaigns.</div></div>';
    return;
  }
  container.innerHTML = `
    <div class="container py-3">
      <h2 class="h5 mb-3">Campaigns / Funds</h2>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">All campaigns</h3>
          <div id="campaigns-list"></div>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">Add campaign</h3>
          <div class="input-group">
            <input type="text" class="form-control" id="camp-name" placeholder="Campaign name">
            <input type="number" class="form-control" id="camp-target" placeholder="Target (Rs)">
            <button class="btn btn-outline-primary" id="camp-add" type="button">Add</button>
          </div>
        </div>
      </div>
    </div>`;

  const renderCampaigns = async () => {
    const list = await getCampaigns();
    const el = container.querySelector('#campaigns-list');
    if (!el) return;
    el.innerHTML = list.map((c) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(c.name)} (target ${formatMoney(c.target || 0)})</span><button class="btn btn-sm btn-outline-danger del-camp" data-id="${escapeAttr(c.id)}">x</button></div>`).join('') || '<div class="text-muted small">No campaigns.</div>';
    el.querySelectorAll('.del-camp').forEach((b) => b.addEventListener('click', async () => { await deleteCampaign(b.dataset.id); renderCampaigns(); }));
  };
  await renderCampaigns();
  container.querySelector('#camp-add').addEventListener('click', async () => {
    const name = container.querySelector('#camp-name').value.trim();
    if (!name) return;
    const target = Math.round((parseFloat(container.querySelector('#camp-target').value) || 0) * 100);
    await saveCampaign({ id: 'camp-' + Date.now(), name, target });
    container.querySelector('#camp-name').value = '';
    container.querySelector('#camp-target').value = '';
    renderCampaigns();
  });
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
