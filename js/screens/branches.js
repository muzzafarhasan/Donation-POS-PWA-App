import { getBranches, saveBranches, can } from '../data.js';

export const title = 'Branches';

export async function render(container) {
  if (!can('settings.access')) {
    container.innerHTML = '<div class="p-3"><div class="alert alert-warning">You do not have permission to manage branches.</div></div>';
    return;
  }
  container.innerHTML = `
    <div class="container py-3">
      <h2 class="h5 mb-3">Branches / locations</h2>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">All branches</h3>
          <div id="branches-list"></div>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">Add branch</h3>
          <div class="input-group">
            <input type="text" class="form-control" id="branch-name" placeholder="Branch name">
            <button class="btn btn-outline-primary" id="branch-add" type="button">Add</button>
          </div>
        </div>
      </div>
    </div>`;

  const renderBranches = async () => {
    const list = await getBranches();
    const el = container.querySelector('#branches-list');
    if (!el) return;
    el.innerHTML = list.map((b) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(b)}</span><button class="btn btn-sm btn-outline-danger del-branch" data-name="${escapeAttr(b)}">x</button></div>`).join('');
    el.querySelectorAll('.del-branch').forEach((btn) => btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const list = (await getBranches()).filter((x) => x !== name);
      if (list.length === 0) list.push('Main');
      await saveBranches(list);
      renderBranches();
    }));
  };
  await renderBranches();
  container.querySelector('#branch-add').addEventListener('click', async () => {
    const name = container.querySelector('#branch-name').value.trim();
    if (!name) return;
    const list = await getBranches();
    if (!list.includes(name)) list.push(name);
    await saveBranches(list);
    container.querySelector('#branch-name').value = '';
    renderBranches();
  });
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
