import { getMembers, saveMember, deleteMember } from '../data.js';
import * as i18n from '../i18n.js';

export const title = 'Members';

export async function render(container) {
  const members = await getMembers();
  container.innerHTML = `
    <div class="container py-3">
      <h2 class="h5 mb-3">Members</h2>
      <div class="card mb-3">
        <div class="card-body">
          <h3 class="h6">Register new member</h3>
          <div class="mb-2">
            <label class="form-label">Name</label>
            <input type="text" class="form-control" id="m-name" autocomplete="name">
          </div>
          <div class="mb-2">
            <label class="form-label">Contact no <span class="text-danger">*</span></label>
            <input type="text" class="form-control" id="m-contact" autocomplete="tel" required>
          </div>
          <div class="mb-2">
            <label class="form-label">ID card number <span class="text-danger">*</span></label>
            <input type="text" class="form-control" id="m-idcard" required>
          </div>
          <button class="btn btn-primary" id="m-save">Register</button>
          <div class="small text-danger mt-2" id="m-err"></div>
        </div>
      </div>
      <input type="search" class="form-control mb-3" id="m-search" placeholder="Search members">
      <ul class="list-group" id="m-list">
        ${members.map((m) => `
          <li class="list-group-item d-flex justify-content-between align-items-center">
            <div>
              <div class="fw-semibold">${escapeHtml(m.name)}${m.id === 'walkin' ? ' <span class="badge bg-secondary">default</span>' : ''}</div>
              <div class="small text-muted">${escapeHtml(m.contactNo || '—')} · ${escapeHtml(m.idCardNo || '—')}</div>
            </div>
            ${m.id === 'walkin' ? '' : `<div class="btn-group btn-group-sm">
              <button class="btn btn-outline-secondary m-edit" data-id="${escapeAttr(m.id)}">Edit</button>
              <button class="btn btn-outline-danger m-del" data-id="${escapeAttr(m.id)}">Delete</button>
            </div>`}
          </li>`).join('')}
      </ul>
    </div>`;
  const errEl = container.querySelector('#m-err');
  container.querySelector('#m-save').addEventListener('click', async () => {
    const name = container.querySelector('#m-name').value.trim();
    const contact = container.querySelector('#m-contact').value.trim();
    const idcard = container.querySelector('#m-idcard').value.trim();
    errEl.textContent = '';
    if (!contact) { errEl.textContent = 'Contact number is required.'; return; }
    if (!idcard) { errEl.textContent = 'ID card number is required.'; return; }
    try {
      await saveMember({ name, contactNo: contact, idCardNo: idcard });
      render(container);
    } catch (e) {
      errEl.textContent = e && e.message ? e.message : 'Could not register member.';
    }
  });
  container.querySelectorAll('.m-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this member? Donations will be reassigned to Walk-in.')) return;
      await deleteMember(btn.dataset.id);
      render(container);
    });
  });
  container.querySelectorAll('.m-edit').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const m = (await getMembers()).find((x) => x.id === id);
      if (!m) return;
      const name = prompt('Name', m.name) ;
      if (name === null) return;
      const contact = prompt('Contact no', m.contactNo);
      if (contact === null) return;
      const idcard = prompt('ID card number', m.idCardNo);
      if (idcard === null) return;
      try {
        await saveMember({ id, name, contactNo: contact.trim(), idCardNo: idcard.trim(), createdAt: m.createdAt });
        render(container);
      } catch (e) {
        alert(e && e.message ? e.message : 'Could not update member.');
      }
    });
  });
  const search = container.querySelector('#m-search');
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      container.querySelectorAll('#m-list li').forEach((li) => {
        li.style.display = li.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });
  }
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
