// Shared receipt printing and QR verify helpers. Used by the Receipts and
// Members screens so both print the same receipt.

import { getSettings, formatReceiptNo } from './data.js';
import { formatMoney } from './format.js';
import * as i18n from './i18n.js';

const QR_CDN = 'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js';

export async function loadQR() {
  if (window.QRCode) return;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = QR_CDN;
    s.onload = res; s.onerror = rej;
    document.head.appendChild(s);
  });
}

export async function qrDataUrl(text, size) {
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

export function verifyUrlFor(d, code) {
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

const PRINT_CSS = `
  *{box-sizing:border-box;}
  body{font-family:sans-serif;padding:20px;max-width:420px;margin:0 auto;}
  table{border-collapse:collapse;width:100%;}
  td,th{border:1px solid #ccc;padding:6px;text-align:left;}
  h1{text-align:center;margin-bottom:4px;}
  .logo{display:block;margin:0 auto 8px;max-width:160px;max-height:80px;object-fit:contain;}
  .org{text-align:center;color:#555;font-size:12px;}
  .receipt + .receipt{page-break-before:always;break-before:page;}
  @media print { body{padding:0;} .receipt + .receipt{page-break-before:always;} }
`;

async function receiptBody(d, settings) {
  const code = (d.id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  const verifyUrl = verifyUrlFor(d, code);
  const qrUrl = await qrDataUrl(verifyUrl, 160);
  return `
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
    <div class="org" style="margin-top:8px;">${escapeHtml(verifyUrl)}</div>`;
}

// One receipt on one page.
export async function printReceipt(d, settings) {
  settings = settings || await getSettings();
  // Open the window before waiting on the QR, so the browser sees it as part
  // of the click and does not block it as a pop-up.
  const w = window.open('', '_blank');
  if (!w) { alert(i18n.tr('Allow pop-ups to print the receipt.')); return; }
  const body = await receiptBody(d, settings);
  w.document.write(`<!DOCTYPE html><html><head><title>Receipt</title><style>${PRINT_CSS}</style></head>
    <body><div class="receipt">${body}</div></body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

// All receipts of one donor in one window, one page per receipt. Opening a
// window per receipt gets the later windows blocked by the browser.
export async function printReceipts(list, settings) {
  list = list || [];
  if (list.length === 0) return;
  if (list.length === 1) return printReceipt(list[0], settings);
  settings = settings || await getSettings();
  const w = window.open('', '_blank');
  if (!w) { alert(i18n.tr('Allow pop-ups to print the receipt.')); return; }
  const parts = [];
  for (const d of list) parts.push(`<div class="receipt">${await receiptBody(d, settings)}</div>`);
  w.document.write(`<!DOCTYPE html><html><head><title>Receipts</title><style>${PRINT_CSS}</style></head>
    <body>${parts.join('')}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }
