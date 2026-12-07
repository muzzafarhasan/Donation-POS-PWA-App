// Money helpers. Amounts are integers in paise end-to-end.
// Display always goes through formatMoney.

export const VERSION = '1.0.0';

export function formatMoney(paise) {
  const n = (Number.isFinite(paise) ? paise : 0) / 100;
  try {
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: 'PKR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch (e) {
    return 'Rs ' + n.toFixed(2);
  }
}

// Convert a typed buffer to integer paise. Returns null on invalid input.
// Rules: digits are rupees; a "." starts paise; max 2 paise digits.
export function paiseFromBuffer(buffer) {
  if (typeof buffer !== 'string') return null;
  const s = buffer.trim();
  if (s === '') return 0;
  if (!/^[0-9]*\.?[0-9]*$/.test(s)) return null;
  if ((s.match(/\./g) || []).length > 1) return null;
  const parts = s.split('.');
  const rupeeStr = parts[0] || '';
  const paiseStr = parts[1] || '';
  if (rupeeStr === '' && paiseStr === '') return null;
  if (paiseStr.length > 2) return null;
  const rupees = rupeeStr === '' ? 0 : parseInt(rupeeStr, 10);
  if (!Number.isFinite(rupees)) return null;
  const padded = (paiseStr + '00').slice(0, 2);
  const paise = paiseStr === '' ? 0 : parseInt(padded, 10);
  if (!Number.isFinite(paise)) return null;
  const total = rupees * 100 + paise;
  if (total < 0) return null;
  return total;
}

// Convert integer paise back to a rupee-first text buffer.
export function paiseToBuffer(paise) {
  const v = Math.max(0, Math.trunc(paise || 0));
  const rupees = Math.trunc(v / 100);
  const rem = v % 100;
  if (rem === 0) return String(rupees);
  if (rem % 10 === 0) return rupees + '.' + (rem / 10);
  return rupees + '.' + String(rem).padStart(2, '0');
}

export function isValidAmount(paise) {
  return Number.isInteger(paise) && paise > 0;
}

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

export function dateOf(iso) {
  return (iso || '').slice(0, 10);
}