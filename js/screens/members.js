import { getMembers, saveMember, deleteMember, getDonations, aggregateDonors, formatReceiptNo, can, getBranches, getSettings } from '../data.js';
import * as sync from '../sync.js';
import { formatMoney } from '../format.js';
import * as i18n from '../i18n.js';

export const title = 'Members';

export async function render(container) {
  const members = await getMembers();
  const donations = await getDonations();
  const donors = aggregateDonors(donations, '');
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
      <div class="mb-3">
        <ul class="nav nav-tabs" id="m-tabs">
          <li class="nav-item"><button class="nav-link active" data-tab="members">Members</button></li>
          <li class="nav-item"><button class="nav-link" data-tab="donors">Donors</button></li>
        </ul>
      </div>
      <div class="mb-3">
        <input type="search" class="form-control" id="m-search" placeholder="Search members">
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
      </div>
      <div id="donors-panel" style="display:none;">
        <input type="search" class="form-control mb-3" id="d-search" placeholder="Search donors">
        <ul class="list-group" id="d-list">
          ${donors.length === 0 ? '<li class="list-group-item text-muted">No donors found.</li>' : donors.map((d) => `
            <li class="list-group-item d-flex justify-content-between align-items-center donor-row" data-key="${escapeAttr(d.key)}">
              <div>
                <div class="fw-semibold">${escapeHtml(d.name)}</div>
                <div class="small text-muted">${d.count} donation${d.count===1?'':'s'}</div>
              </div>
              <div class="d-flex align-items-center gap-2">
                <div class="fw-bold">${formatMoney(d.total)}</div>
                <button class="btn btn-sm btn-outline-primary donor-view" data-key="${escapeAttr(d.key)}">${i18n.tr('View')}</button>
              </div>
            </li>`).join('')}
        </ul>
      </div>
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
  // tab switching
  container.querySelectorAll('#m-tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('#m-tabs button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      container.querySelector('#m-list').parentElement.style.display = tab === 'members' ? '' : 'none';
      container.querySelector('#donors-panel').style.display = tab === 'donors' ? '' : 'none';
    });
  });
  // member search
  const mSearch = container.querySelector('#m-search');
  if (mSearch) {
    mSearch.addEventListener('input', () => {
      const q = mSearch.value.trim().toLowerCase();
      container.querySelectorAll('#m-list li').forEach((li) => {
        li.style.display = li.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });
  }
  // donor search
  const dSearch = container.querySelector('#d-search');
  if (dSearch) {
    let query = '';
    const renderDonors = (q) => {
      const filtered = aggregateDonors(donations, q);
      const list = container.querySelector('#d-list');
      if (list) {
        list.innerHTML = filtered.length === 0 ? '<li class="list-group-item text-muted">No donors found.</li>' : filtered.map((d) => `
          <li class="list-group-item d-flex justify-content-between align-items-center donor-row" data-key="${escapeAttr(d.key)}">
            <div>
              <div class="fw-semibold">${escapeHtml(d.name)}</div>
              <div class="small text-muted">${d.count} donation${d.count===1?'':'s'}</div>
            </div>
            <div class="d-flex align-items-center gap-2">
              <div class="fw-bold">${formatMoney(d.total)}</div>
              <button class="btn btn-sm btn-outline-primary donor-view" data-key="${escapeAttr(d.key)}">${i18n.tr('View')}</button>
            </div>
          </li>`).join('');
      }
    };
    dSearch.addEventListener('input', () => {
      query = dSearch.value.trim();
      renderDonors(query);
    });
  }

  // donor detail button (reuses the donation-list modal + printCertificate/statement logic)
  container.querySelectorAll('.donor-view').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.key;
      const donor = aggregateDonors(donations, '').find((d) => d.key === key);
      if (!donor) return;
      await viewDonorDonations(donor, donations);
    });
  });
}

const refresh = () => { try { window.App && window.App.renderCurrent(); } catch (e) {} };

async function viewDonorDonations(donor, donations) {
  const settings = await getSettings();
  const dList = donor.donations.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const html = `
    <div class="modal fade" id="donor-modal" tabindex="-1">
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">${escapeHtml(donor.name)} — ${i18n.tr('Donations')}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body" id="donor-body">
            <div class="text-center mb-3">
              ${settings.receiptLogo ? `<img src="${escapeAttr(settings.receiptLogo)}" alt="" style="max-width:140px;max-height:70px;object-fit:contain;margin-bottom:6px;">` : ''}
              <div class="fw-bold">${escapeHtml(settings.orgName || i18n.tr('Donation Receipts'))}</div>
              ${settings.orgAddress ? `<div class="small text-muted">${escapeHtml(settings.orgAddress)}</div>` : ''}
            </div>
            <table class="table table-sm mb-3">
              <tr><th>${i18n.tr('Donor')}</th><td>${escapeHtml(donor.name)}</td></tr>
              ${donor.memberId ? `<tr><th>${i18n.tr('Member ID')}</th><td><code>${escapeHtml(donor.memberId)}</code></td></tr>` : ''}
              <tr><th>${i18n.tr('Total')}</th><td>${formatMoney(donor.total)}</td></tr>
              <tr><th>${i18n.tr('Count')}</th><td>${donor.count}</td></tr>
            </table>
            <table class="table table-sm table-hover">
              <thead>
                <tr>
                  <th>${i18n.tr('Receipt #')}</th>
                  <th>${i18n.tr('Date')}</th>
                  <th>${i18n.tr('Amount')}</th>
                  <th>${i18n.tr('Purpose')}</th>
                  <th>${i18n.tr('Mode')}</th>
                  <th>${i18n.tr('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                ${dList.map((d) => {
                  const rowCode = (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
                  return `
                    <tr>
                      <td><code>${escapeHtml(formatReceiptNo(d.receiptNo) || d.id)}</code> <small class="text-muted">${can('donation.refund') ? `<a class="ms-1 small" href="#/verify?code=${escapeAttr(rowCode)}">${i18n.tr('Verify')}</a>` : ''}</small></td>
                      <td>${escapeHtml((d.createdAt || '').slice(0, 10))}</td>
                      <td class="fw-semibold">${formatMoney(d.amount)}</td>
                      <td>${escapeHtml(d.purpose || '')}</td>
                      <td>${escapeHtml(d.mode || '')}</td>
                      <td>
                        <button type="button" class="btn btn-sm btn-outline-success print-d" data-id="${escapeAttr(d.id)}">${i18n.tr('Print')}</button>
                        ${d.photo ? `<button type="button" class="btn btn-sm btn-outline-secondary view-photo" data-id="${escapeAttr(d.id)}">${i18n.tr('Photo')}</button>` : ''}
                      </td>
                    </tr>`;
                }).join('') || `<tr><td colspan="6" class="text-center text-muted">${i18n.tr('No donations found.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">${i18n.tr('Close')}</button>
            <button type="button" class="btn btn-primary" id="print-all-donor">${i18n.tr('Print all')}</button>
          </div>
        </div>
      </div>
    </div>`;
  showModal(html, () => {
    document.getElementById('print-all-donor').addEventListener('click', async () => {
      for (const d of dList) {
        await printReceipt(d, settings);
      }
      refresh();
    });
    container.querySelectorAll('.print-d').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const d = dList.find((x) => x.id === btn.dataset.id);
        if (d) {
          await printReceipt(d, settings);
          refresh();
        }
      });
    });
    container.querySelectorAll('.view-photo').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = dList.find((x) => x.id === btn.dataset.id);
        if (d && d.photo) viewPhotoModal(d.photo, d, donations, settings, refreshFn);
      });
    });
  });
}

function viewPhotoModal(photo, d, donations, settings, refreshFn) {
  const html = `
    <div class="modal fade" id="photo-modal" tabindex="-1">
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">${i18n.tr('Receipt photo')}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body text-center">
            <img src="${escapeAttr(photo)}" alt="receipt" style="max-width:100%;max-height:80vh;">
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">${i18n.tr('Close')}</button>
            <button type="button" class="btn btn-outline-primary" id="print-photo">${i18n.tr('Print')}</button>
          </div>
        </div>
      </div>
    </div>`;
  showModal(html, () => {
    document.getElementById('print-photo').addEventListener('click', async () => {
      if (d) {
        await printReceipt(d, settings);
        if (refreshFn) refreshFn();
      }
    });
  });
}

async function printReceipt(d, settings) {
  const code = (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  const verifyUrl = verifyUrlFor(d, code);
  const qrUrl = await qrDataUrl(verifyUrl, 160);
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><title>Receipt</title>
    <style>
      body{font-family:sans-serif;padding:20px;max-width:420px;margin:0 auto;}
      table{border-collapse:collapse;width:100%;}
      td,th{border:1px solid #ccc;padding:6px;text-align:left;}
      h1{text-align:center;margin-bottom:4px;}
      .logo{display:block;margin:0 auto 8px;max-width:160px;max-height:80px;object-fit:contain;}
      .org{text-align:center;color:#555;font-size:12px;}
      @media print { body{padding:0;} }
    </style>
    </head><body>
    ${settings.receiptLogo ? `<img class="logo" src="${escapeAttr(settings.receiptLogo)}" alt="">` : ''}
    <h1>${escapeHtml(settings.orgName || i18n.tr('Donation Receipt'))}</h1>
    ${settings.orgAddress ? `<div class="org">${escapeHtml(settings.orgAddress)}</div>` : ''}
    <p>Date: ${escapeHtml((d.createdAt||'').slice(0,10))}</p>
    <table>
      <tr><th>Donor</th><td>${escapeHtml(d.donorName||'Anonymous')}</td></tr>
      <tr><th>Amount</th><td>${formatMoney(d.amount)}</td></tr>
      <tr><th>Purpose</th><td>${escapeHtml(d.purpose||'')}</td></tr>
      <tr><th>Mode</th><td>${escapeHtml(d.mode||'')}</td></tr>
      <tr><th>Note</th><td>${escapeHtml(d.note||'')}</td></tr>
      <tr><th>Receipt #</th><td>${escapeHtml(formatReceiptNo(d.receiptNo) || d.id)}</td></tr>
      <tr><th>Verify code</th><td><code>${escapeHtml(code)}</code></td></tr>
    </table>
    ${qrUrl ? `<div class="text-center" style="margin-top:12px;"><img src="${qrUrl}" alt="QR" width="160" height="160"><div class="org" style="margin-top:4px;">Scan to verify receipt</div></div>` : ''}
    <div class="org" style="margin-top:8px;">${escapeHtml(verifyUrl)}</div>
    </body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

function verifyUrlFor(d, code) {
  const payload = buildVerifyPayload(d);
  return location.origin + location.pathname + '#/verify?code=' + code + '&p=' + payload;
}

function buildVerifyPayload(d) {
  const data = {
    id: d.id, amount: d.amount, donorName: d.donorName || '', memberId: d.memberId || '', purpose: d.purpose || '',
    mode: d.mode || '', createdAt: d.createdAt || '', campaignId: d.campaignId || '',
    donationType: d.donationType || 'cash', item: d.item || '',
    chainPrev: d.chainPrev || '', chainHash: d.chainHash || '',
  };
  return b64urlEncode(JSON.stringify(data));
}

function b64urlEncode(s) {
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function qrDataUrl(text, size) {
  size = size || 160;
  try { await loadQR(); } catch (e) { console.error(e); return ''; }
  if (!window.QRCode) return '';
  const div = document.createElement('div');
  div.style.position = 'absolute'; div.style.left = '-9999px';
  document.body.appendChild(div);
  try { new window.QRCode(div, { text, width: size, height: size }); } catch (e) { console.error(e); }
  await new Promise((r) => setTimeout(r, 80));
  let url = '';
  const canvas = div.querySelector('canvas');
  if (canvas) { try { url = canvas.toDataURL('image/png'); } catch (e) {} }
  if (!url) { const img = div.querySelector('img'); if (img) url = img.src; }
  div.remove();
  return url;
}

async function loadQR() {
  if (window.QRCode) return;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js';
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
