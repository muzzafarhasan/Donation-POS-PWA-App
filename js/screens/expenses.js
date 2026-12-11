import { getExpenses, saveExpense, deleteExpense, can } from '../data.js';
import { formatMoney } from '../format.js';
import * as i18n from '../i18n.js';

export const title = 'Expenses';

export async function render(container) {
  if (!can('settings.access')) {
    container.innerHTML = '<div class="p-3"><div class="alert alert-warning">You do not have permission to manage expenses.</div></div>';
    return;
  }
  container.innerHTML = `
    <div class="container py-3">
      <h2 class="h5 mb-3">Expenses (outflows)</h2>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">All expenses</h3>
          <div id="expenses-list"></div>
        </div>
      </div>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6 mb-2">Add expense</h3>
          <div class="row g-2 mb-2">
            <div class="col-6"><input type="text" class="form-control" id="exp-cat" placeholder="Category"></div>
            <div class="col-6"><input type="number" step="0.01" class="form-control" id="exp-amount" placeholder="Amount (Rs)"></div>
            <div class="col-12"><input type="text" class="form-control" id="exp-note" placeholder="Note"></div>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="exp-add" type="button">Add expense</button>
        </div>
      </div>
    </div>`;

  const renderExpenses = async () => {
    const list = await getExpenses();
    const el = container.querySelector('#expenses-list');
    if (!el) return;
    el.innerHTML = list.map((e) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(e.category || 'Expense')} — ${formatMoney(e.amount)} ${e.note ? '· ' + escapeHtml(e.note) : ''}</span><button class="btn btn-sm btn-outline-danger del-exp" data-id="${escapeAttr(e.id)}">x</button></div>`).join('') || '<div class="text-muted small">No expenses.</div>';
    el.querySelectorAll('.del-exp').forEach((b) => b.addEventListener('click', async () => { await deleteExpense(b.dataset.id); renderExpenses(); }));
  };
  await renderExpenses();
  container.querySelector('#exp-add').addEventListener('click', async () => {
    const cat = container.querySelector('#exp-cat').value.trim() || 'Expense';
    const amt = Math.round((parseFloat(container.querySelector('#exp-amount').value) || 0) * 100);
    if (amt <= 0) { alert(i18n.tr('Amount required.')); return; }
    await saveExpense({ id: 'exp-' + Date.now(), category: cat, amount: amt, note: container.querySelector('#exp-note').value.trim(), createdAt: new Date().toISOString() });
    container.querySelector('#exp-cat').value = '';
    container.querySelector('#exp-amount').value = '';
    container.querySelector('#exp-note').value = '';
    renderExpenses();
  });
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
