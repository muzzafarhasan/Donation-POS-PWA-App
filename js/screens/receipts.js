import { getDonations, deleteDonation, getSettings, saveDonation, refundDonation, getMembers, getMembersMap, resolveDonationMember, formatReceiptNo, can } from '../data.js';
import * as sync from '../sync.js';
import { formatMoney } from '../format.js';
import * as i18n from '../i18n.js';

export const title = 'Receipts';

let search = '';
let from = '';
let to = '';
let lastDeleted = null;
let currentMemberMap = new Map();
let undoTimer = null;

export async function render(container) {
  const raw = await getDonations();
  const members = await getMembers();
  currentMemberMap = getMembersMap(members);
  const all = raw.map((d) => ({ ...d, donorName: resolveDonationMember(currentMemberMap, d).name }));
  const pendingIds = sync.pendingIds ? sync.pendingIds() : [];
  // Check for storage errors that would make the ledger appear empty
  const storageError = donationsStore._lastError || '';
  const filtered = all.filter((d) => {
    const q = search.toLowerCase();
    const matchQ = !q || (d.donorName || '').toLowerCase().includes(q) || (d.purpose || '').toLowerCase().includes(q) || (d.note || '').toLowerCase().includes(q);
    const date = (d.createdAt || '').slice(0, 10);
    const matchFrom = !from || date >= from;
    const matchTo = !to || date <= to;
    return matchQ && matchFrom && matchTo;
  }).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  // Show storage error at top if donations couldn't be read
  const errorHtml = storageError ? `
    <div class="alert alert-danger mt-3" role="alert">
      <strong>Storage error:</strong> ${escapeHtml(storageError)}
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>` : '';

  container.innerHTML = `
    <div class="container py-3">
      ${errorHtml}
      <div class="row g-2 mb-3">
        <div class="col-12">
          <input type="search" class="form-control" id="search" placeholder="Search donor, purpose, note" value="${escapeAttr(search)}">
        </div>
        <div class="col-6">
          <input type="date" class="form-control" id="from" value="${escapeAttr(from)}">
        </div>
        <div class="col-6">
          <input type="date" class="form-control" id="to" value="${escapeAttr(to)}">
        </div>
      </div>
      <ul class="list-group">
        ${filtered.length === 0 ? '<li class="list-group-item text-muted">No receipts found.</li>' : ''}
        ${filtered.map((d) => {
          const initial = (d.donorName || 'A').trim().charAt(0).toUpperCase() || 'A';
          const isOffline = pendingIds.includes(d.id || '');
          return `
          <li class="list-group-item receipt-item${isOffline ? ' offline' : ''}">
            <div class="d-flex align-items-center gap-3">
              <div class="receipt-avatar">${escapeHtml(initial)}</div>
              <div class="flex-grow-1 min-w-0">
                <div class="d-flex justify-content-between align-items-baseline gap-2 flex-wrap">
                  <span class="fw-semibold text-truncate">${escapeHtml(d.donorName || 'Anonymous')}</span>
                  <span class="receipt-amount">${formatMoney(d.amount)}</span>
                  ${isOffline ? '<span class="badge bg-warning text-dark small offline-badge">offline</span>' : ''}
                </div>
                <div class="small text-muted text-truncate">${escapeHtml(formatReceiptNo(d.receiptNo) || d.id)} · ${escapeHtml(d.purpose || '')} · ${escapeHtml(d.mode || '')}</div>
                <div class="d-flex justify-content-between align-items-center mt-2 gap-2 flex-wrap">
                  <span class="small text-muted">${(d.createdAt || '').slice(0,10)}</span>
                  <div class="btn-group btn-group-sm">
                    <button class="btn btn-outline-primary view" data-id="${escapeAttr(d.id)}">View</button>
                    ${can('donation.delete') ? `<button class="btn btn-outline-danger del" data-id="${escapeAttr(d.id)}">Delete</button>` : ''}
                  </div>
                </div>
              </div>
            </div>
          </li>`;
        }).join('')}
      </ul>
    </div>`;
  container.querySelector('#search').addEventListener('input', (e) => { search = e.target.value; rerender(container); });
  container.querySelector('#from').addEventListener('change', (e) => { from = e.target.value; rerender(container); });
  container.querySelector('#to').addEventListener('change', (e) => { to = e.target.value; rerender(container); });
  container.querySelectorAll('.view').forEach((btn) => {
    btn.addEventListener('click', () => viewReceipt(all.find((d) => d.id === btn.dataset.id)));
  });
  container.querySelectorAll('.del').forEach((btn) => {
    btn.addEventListener('click', () => confirmDelete(btn.dataset.id, container, all));
  });
}

function rerender(container) { render(container); }

async function viewReceipt(d) {
  if (!d) return;
  const settings = await getSettings();
  const code = (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  const html = `
    <div class="modal fade" id="receiptModal" tabindex="-1">
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title">${i18n.tr('Receipt')}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body" id="receipt-body">
            <div class="text-center mb-3">
              ${settings.receiptLogo ? `<img src="${escapeAttr(settings.receiptLogo)}" alt="" style="max-width:140px;max-height:70px;object-fit:contain;margin-bottom:6px;">` : ''}
              <div class="fw-bold">${escapeHtml(settings.orgName || i18n.tr('Donation Receipt'))}</div>
              ${settings.orgAddress ? `<div class="small text-muted">${escapeHtml(settings.orgAddress)}</div>` : ''}
              <div class="small text-muted">${escapeHtml((d.createdAt || '').slice(0,10))}</div>
            </div>
            <table class="table table-sm">
              <tr><th>${i18n.tr('Donor')}</th><td>${escapeHtml(d.donorName || 'Anonymous')}</td></tr>
              ${(() => { const m = resolveDonationMember(currentMemberMap, d); return `<tr><th>${i18n.tr('Contact no')}</th><td>${escapeHtml(m.contactNo || '—')}</td></tr><tr><th>${i18n.tr('ID card no')}</th><td>${escapeHtml(m.idCardNo || '—')}</td></tr>`; })()}
              <tr><th>${i18n.tr('Amount')}</th><td>${formatMoney(d.amount)}</td></tr>
              <tr><th>${i18n.tr('Purpose')}</th><td>${escapeHtml(d.purpose || '')}</td></tr>
              <tr><th>${i18n.tr('Mode')}</th><td>${escapeHtml(d.mode || '')}</td></tr>
              <tr><th>${i18n.tr('Type')}</th><td>${escapeHtml(d.donationType || 'cash')}${d.item ? ' · ' + escapeHtml(d.item) + ' x' + escapeHtml(String(d.quantity || 1)) : ''}</td></tr>
              <tr><th>${i18n.tr('Note')}</th><td>${escapeHtml(d.note || '')}</td></tr>
              <tr><th>${i18n.tr('Receipt #')}</th><td>${escapeHtml(formatReceiptNo(d.receiptNo) || d.id)}</td></tr>
              <tr><th>${i18n.tr('Verify code')}</th><td><code>${escapeHtml(code)}</code> <button class="btn btn-sm btn-outline-secondary ms-1" id="copy-code">${i18n.tr('Copy')}</button> <a class="ms-1 small" href="#/verify?code=${escapeAttr(code)}">${i18n.tr('Verify')}</a></td></tr>
            </table>
            <div class="text-center mt-2">
              <div id="qr-box" style="display:inline-block;border:1px solid #ddd;border-radius:8px;padding:4px;"></div>
              <div class="small text-muted mt-1">${i18n.tr('Scan to verify receipt')}</div>
            </div>
            ${d.photo ? `<div class="mt-2 text-center"><img src="${escapeAttr(d.photo)}" alt="slip" style="max-width:100%;border-radius:8px;"></div>` : ''}
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">${i18n.tr('Close')}</button>
            ${can('donation.refund') ? `<button type="button" class="btn btn-outline-warning" id="refund-receipt">${i18n.tr('Refund')}</button>` : ''}
            <button type="button" class="btn btn-outline-secondary" id="thermal-receipt">${i18n.tr('Thermal')}</button>
            <button type="button" class="btn btn-outline-success" id="sms-receipt">${i18n.tr('SMS')}</button>
            <button type="button" class="btn btn-outline-success" id="wa-receipt">${i18n.tr('WhatsApp')}</button>
            <button type="button" class="btn btn-outline-secondary" id="share-receipt">${i18n.tr('Share')}</button>
            <button type="button" class="btn btn-primary" id="print-receipt">${i18n.tr('Print')}</button>
          </div>
        </div>
      </div>
    </div>`;
  showModal(html, () => {
    document.getElementById('print-receipt').addEventListener('click', () => printReceipt(d, settings));
    const th = document.getElementById('thermal-receipt');
    if (th) th.addEventListener('click', () => thermalPrint(d, settings));
    const sms = document.getElementById('sms-receipt');
    if (sms) sms.addEventListener('click', () => shareReceipt('sms', d, settings));
    const wa = document.getElementById('wa-receipt');
    if (wa) wa.addEventListener('click', () => shareReceipt('whatsapp', d, settings));
    const sh = document.getElementById('share-receipt');
    if (sh) sh.addEventListener('click', () => shareReceipt('share', d, settings));
    const rf = document.getElementById('refund-receipt');
    if (rf) rf.addEventListener('click', async () => {
      const reason = prompt(i18n.tr('Reason for refund (optional):')) || '';
      await refundDonation(d.id, reason);
      const modalEl = document.getElementById('receiptModal');
      const m = bootstrap.Modal.getInstance(modalEl);
      if (m) m.hide();
      // reload receipts list
      const container = document.querySelector('main');
      if (container) await render(container);
    });
    const cb = document.getElementById('copy-code');
    if (cb) cb.addEventListener('click', () => {
      navigator.clipboard && navigator.clipboard.writeText(code);
      cb.textContent = i18n.tr('Copied');
    });
    // QR code for verification link
    (async () => {
      const box = document.getElementById('qr-box');
      if (!box) return;
      const url = verifyUrlFor(d, code);
      if (!window.QRCode) {
        try {
          await new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js';
            s.onload = res; s.onerror = rej;
            document.head.appendChild(s);
          });
        } catch (e) { console.error('QR lib load failed', e); return; }
      }
      try {
        box.innerHTML = '';
        if (window.QRCode) new window.QRCode(box, { text: url, width: 160, height: 160 });
      } catch (e) { console.error('QR render failed', e); }
    })();
  });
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

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

async function thermalLogoData(settings) {
  if (!settings || !settings.receiptLogo) return null;
  try {
    const img = await loadImage(settings.receiptLogo);
    const maxW = 384;
    const natW = img.naturalWidth || maxW;
    const natH = img.naturalHeight || maxW;
    const scale = Math.min(1, maxW / natW);
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const bytesPerRow = Math.ceil(w / 8);
    const bytes = new Uint8Array(bytesPerRow * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = pixels[i + 3] / 255;
        // Composite over white, then threshold to 1-bit (set bit = black dot).
        const lum = (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) * a + 255 * (1 - a);
        if (lum < 128) bytes[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    return { width: w, height: h, bytesPerRow, bytes };
  } catch (e) {
    console.error('thermal logo render failed', e);
    return null;
  }
}

function verifyUrlFor(d, code) {
  const payload = buildVerifyPayload(d);
  return location.origin + location.pathname + '#/verify?code=' + code + '&p=' + payload;
}

export function buildVerifyPayload(d) {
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

export async function shareReceipt(channel, d, settings) {
  settings = settings || await getSettings();
  const code = (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  const text = receiptText(d, settings, code, verifyUrlFor(d, code));
  if (channel === 'sms') {
    location.href = 'sms:?&body=' + encodeURIComponent(text);
  } else if (channel === 'whatsapp') {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  } else if (navigator.share) {
    try { await navigator.share({ title: 'Donation receipt', text }); } catch (e) {}
  } else {
    try { await navigator.clipboard.writeText(text); alert(i18n.tr('Copied')); } catch (e) { alert(i18n.tr('Not supported.')); }
  }
}

export function receiptText(d, settings, code, url) {
  const lines = [];
  lines.push(settings.orgName || i18n.tr('Donation Receipt'));
  lines.push(i18n.tr('Receipt #:') + ' ' + (formatReceiptNo(d.receiptNo) || d.id));
  lines.push(i18n.tr('Donor:') + ' ' + (d.donorName || 'Anonymous'));
  lines.push(i18n.tr('Amount:') + ' ' + formatMoney(d.amount));
  lines.push(i18n.tr('Purpose:') + ' ' + (d.purpose || ''));
  lines.push(i18n.tr('Date:') + ' ' + (d.createdAt || '').slice(0, 10));
  lines.push(i18n.tr('Verify code:') + ' ' + code);
  if (url) lines.push(i18n.tr('Verify:') + ' ' + url);
  return lines.join('\n');
}

async function printReceipt(d, settings) {
  settings = settings || await getSettings();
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

function confirmDelete(id, container, all) {
  const d = (all || []).find((x) => x.id === id);
  if (!d) return;
  if (!confirm(i18n.tr('Delete this donation?'))) return;
  deleteDonation(id).then(() => {
    showUndoToast(d, container);
  });
}

function showUndoToast(d, container) {
  lastDeleted = d;
  if (undoTimer) clearTimeout(undoTimer);
  let t = document.getElementById('undo-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'undo-toast';
    t.className = 'position-fixed bottom-0 start-50 translate-middle-x mb-5 p-2';
    t.style.zIndex = '1080';
    document.body.appendChild(t);
  }
  t.innerHTML = `<div class="alert alert-warning shadow d-flex align-items-center gap-2">Deleted. <button class="btn btn-sm btn-outline-dark" id="undo-del">Undo</button></div>`;
  document.getElementById('undo-del').addEventListener('click', async () => {
    if (lastDeleted) {
      await saveDonation(lastDeleted);
      if (!sync.isOnline()) sync.markPending(lastDeleted.id);
      lastDeleted = null;
      t.innerHTML = '';
      rerender(container);
    }
  });
  undoTimer = setTimeout(() => {
    lastDeleted = null;
    if (t) t.innerHTML = '';
  }, 5000);
}

async function thermalPrint(d, settings) {
  settings = settings || await getSettings();
  const code = (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  const verifyUrl = verifyUrlFor(d, code);
  const lines = [];
  const esc = (s) => String(s || '');
  lines.push(esc(settings.orgName || i18n.tr('Donation Receipt')));
  if (settings.orgAddress) lines.push(esc(settings.orgAddress));
  lines.push('Date: ' + (d.createdAt || '').slice(0, 10));
  lines.push('Donor: ' + (d.donorName || 'Anonymous'));
  lines.push('Amount: ' + formatMoney(d.amount));
  lines.push('Purpose: ' + (d.purpose || ''));
  lines.push('Mode: ' + (d.mode || ''));
  lines.push('Receipt #: ' + (formatReceiptNo(d.receiptNo) || d.id));
  lines.push('Verify code: ' + code);
  lines.push('Verify: ' + verifyUrl);
  const logo = await thermalLogoData(settings);
  // Build ESC/POS bytes
  const enc = new TextEncoder();
  const parts = [];
  parts.push(new Uint8Array([0x1b, 0x40])); // init
  parts.push(new Uint8Array([0x1b, 0x61, 0x01])); // center
  if (logo) {
    // GS v 0 raster bit image (monochrome, centered)
    const xL = logo.bytesPerRow & 0xff, xH = (logo.bytesPerRow >> 8) & 0xff;
    const yL = logo.height & 0xff, yH = (logo.height >> 8) & 0xff;
    parts.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH]));
    parts.push(logo.bytes);
    parts.push(enc.encode('\n'));
  }
  for (const l of lines) { parts.push(enc.encode(l + '\n')); }
  // ESC/POS QR code for verification link
  try {
    const data = new TextEncoder().encode(verifyUrl);
    const storeHeader = [0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00];
    parts.push(new Uint8Array(storeHeader));
    parts.push(new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x06])); // module size
    parts.push(new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31])); // error correction M
    const len = data.length + 3;
    const pL = len & 0xff;
    const pH = (len >> 8) & 0xff;
    const store = [0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30];
    parts.push(new Uint8Array(store));
    parts.push(data);
    parts.push(new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30])); // print
    parts.push(new Uint8Array([0x0a]));
  } catch (e) { /* ignore */ }
  parts.push(new Uint8Array([0x1d, 0x56, 0x00])); // cut
  let len = 0; for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let off = 0; for (const p of parts) { out.set(p, off); off += p.length; }
  // Try Web Serial
  if (navigator.serial) {
    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 9600 });
      const writer = port.writable.getWriter();
      await writer.write(out);
      writer.releaseLock();
      await port.close();
      alert(i18n.tr('Sent to printer.'));
      return;
    } catch (e) { /* fall through */ }
  }
  // Fallback: download
  const blob = new Blob([out], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'receipt.escpos';
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

function showModal(html, onShown) {
  const active = document.activeElement;
  if (active && active !== document.body && typeof active.blur === 'function' && active.closest && active.closest('.modal')) active.blur();
  document.querySelectorAll('.modal').forEach((m) => { try { m.setAttribute('inert', ''); } catch (e) {} m.remove(); });
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  document.body.appendChild(wrap.firstElementChild);
  const el = document.getElementById(html.match(/id="([^"]+)"/)[1]);
  try { i18n.applyTranslations(el); } catch (e) {}
  const modal = new bootstrap.Modal(el);
  el.addEventListener('hide.bs.modal', () => {
    const a = document.activeElement;
    if (a && el.contains(a) && typeof a.blur === 'function') a.blur();
  });
  el.addEventListener('shown.bs.modal', () => { if (onShown) onShown(); }, { once: true });
  modal.show();
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }