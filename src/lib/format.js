export const CURRENCIES = [
  { code: 'CAD', label: 'Canadian Dollar', locale: 'en-CA' },
  { code: 'USD', label: 'US Dollar', locale: 'en-US' },
  { code: 'EUR', label: 'Euro', locale: 'de-DE' },
  { code: 'GBP', label: 'British Pound', locale: 'en-GB' },
  { code: 'AUD', label: 'Australian Dollar', locale: 'en-AU' },
  { code: 'NZD', label: 'New Zealand Dollar', locale: 'en-NZ' },
  { code: 'CHF', label: 'Swiss Franc', locale: 'de-CH' },
  { code: 'JPY', label: 'Japanese Yen', locale: 'ja-JP' },
  { code: 'INR', label: 'Indian Rupee', locale: 'en-IN' },
  { code: 'MXN', label: 'Mexican Peso', locale: 'es-MX' },
  { code: 'AED', label: 'UAE Dirham', locale: 'en-AE' },
  { code: 'SAR', label: 'Saudi Riyal', locale: 'en-SA' },
  { code: 'EGP', label: 'Egyptian Pound', locale: 'en-EG' },
  { code: 'CNY', label: 'Chinese Yuan', locale: 'zh-CN' },
  { code: 'BRL', label: 'Brazilian Real', locale: 'pt-BR' },
];

const cache = new Map();

function formatter(currency, opts) {
  const key = currency + JSON.stringify(opts);
  if (!cache.has(key)) {
    const meta = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];
    cache.set(key, new Intl.NumberFormat(meta.locale, { style: 'currency', currency: meta.code, ...opts }));
  }
  return cache.get(key);
}

/** Full money format, e.g. $1,234.56 */
export function fmtMoney(value, currency = 'CAD', { decimals = 2, sign = false } = {}) {
  const n = Number(value) || 0;
  const s = formatter(currency, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Math.abs(n));
  if (n < 0) return '−' + s;
  if (sign && n > 0) return '+' + s;
  return s;
}

/** Compact money for axes and tight spaces, e.g. $12.4K */
export function fmtCompact(value, currency = 'CAD') {
  const n = Number(value) || 0;
  if (Math.abs(n) < 1000) return fmtMoney(n, currency, { decimals: 0 });
  const s = formatter(currency, { notation: 'compact', maximumFractionDigits: 1 }).format(Math.abs(n));
  return n < 0 ? '−' + s : s;
}

export function fmtPct(value, { decimals = 1, sign = false } = {}) {
  if (value == null || !isFinite(value)) return '—';
  const s = Math.abs(value).toFixed(decimals) + '%';
  if (value < 0) return '−' + s;
  if (sign && value > 0) return '+' + s;
  return s;
}

export function currencySymbol(currency = 'CAD') {
  const parts = formatter(currency, { maximumFractionDigits: 0 }).formatToParts(0);
  return parts.find((p) => p.type === 'currency')?.value || '$';
}

/** Parse loosely-formatted amounts: "$1,234.50", "(45.00)", "45.00-", "1.234,50 €", "12.50 CR". */
export function parseAmount(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, ''); }
  if (/\bDR\b/i.test(s)) neg = true;
  s = s.replace(/\b(CR|DR)\b/gi, '');
  if (s.includes('−') || /^[^\d]*-/.test(s)) neg = true;
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return null;
  // Decide decimal separator: the last of . or , followed by 1-2 digits.
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastComma > lastDot && /,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
