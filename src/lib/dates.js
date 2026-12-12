// All dates are stored as local 'YYYY-MM-DD' strings and months as 'YYYY-MM'.
// Never pass these through `new Date(str)` directly: that parses as UTC and
// shifts the day in negative-offset time zones (e.g. Canada).

const pad = (n) => String(n).padStart(2, '0');

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO() {
  return toISO(new Date());
}

export function monthKey(iso) {
  return iso.slice(0, 7);
}

export function currentMonth() {
  return monthKey(todayISO());
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/** Add months, clamping the day (Jan 31 + 1 month = Feb 28). `anchorDay` keeps a bill on the 31st from drifting. */
export function addMonths(iso, n, anchorDay) {
  const d = parseISO(iso);
  const day = anchorDay || d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  target.setDate(Math.min(day, daysInMonth(target.getFullYear(), target.getMonth())));
  return toISO(target);
}

export function shiftMonth(mk, n) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthRange(mk) {
  const [y, m] = mk.split('-').map(Number);
  return { start: `${mk}-01`, end: `${mk}-${pad(daysInMonth(y, m - 1))}` };
}

/** Last `count` month keys ending at (and including) `endMk`, oldest first. */
export function lastMonths(endMk, count) {
  return Array.from({ length: count }, (_, i) => shiftMonth(endMk, i - count + 1));
}

export function monthsBetween(fromMk, toMk) {
  const [y1, m1] = fromMk.split('-').map(Number);
  const [y2, m2] = toMk.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function daysBetween(fromIso, toIso) {
  return Math.round((parseISO(toIso) - parseISO(fromIso)) / 86400000);
}

export function formatMonth(mk, style = 'long') {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-CA', {
    month: style === 'short' ? 'short' : 'long',
    year: style === 'monthOnly' ? undefined : 'numeric',
  });
}

export function formatMonthShort(mk) {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-CA', { month: 'short' }) + ` ’${String(y).slice(2)}`;
}

export function formatDate(iso, opts = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!iso) return '';
  return parseISO(iso).toLocaleDateString('en-CA', opts);
}

export function relativeDay(iso, today = todayISO()) {
  const diff = daysBetween(today, iso);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${-diff} days overdue`;
  return `In ${diff} days`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function valid(y, m, d) {
  if (!(y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1)) return null;
  if (d > daysInMonth(y, m - 1)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const fixYear = (y) => (y < 100 ? 2000 + y : y);

/** Parse a bank-statement date string in the given format. Returns ISO or null. */
export function parseDateWithFormat(raw, fmt) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (fmt === 'ymd') {
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return valid(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    return m ? valid(+m[1], +m[2], +m[3]) : null;
  }
  if (fmt === 'mdy' || fmt === 'dmy') {
    const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (!m) return null;
    const [a, b, y] = [+m[1], +m[2], fixYear(+m[3])];
    return fmt === 'mdy' ? valid(y, a, b) : valid(y, b, a);
  }
  if (fmt === 'text') {
    // "Dec 05, 2026", "05 Dec 2026", "05-Dec-2026", "December 5 2026"
    let m = s.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{2,4})/);
    if (m) {
      const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
      return mi >= 0 ? valid(fixYear(+m[3]), mi + 1, +m[2]) : null;
    }
    m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,})\.?[\s-],?(\d{2,4})/);
    if (m) {
      const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
      return mi >= 0 ? valid(fixYear(+m[3]), mi + 1, +m[1]) : null;
    }
    return null;
  }
  return null;
}

export const DATE_FORMATS = [
  { id: 'ymd', label: 'YYYY-MM-DD' },
  { id: 'mdy', label: 'MM/DD/YYYY' },
  { id: 'dmy', label: 'DD/MM/YYYY' },
  { id: 'text', label: 'Dec 05, 2026' },
];

/** Pick the first format that parses every sample. Prefers DD/MM when a first field > 12 appears. */
export function detectDateFormat(samples) {
  const vals = samples.filter((s) => String(s || '').trim());
  if (!vals.length) return 'ymd';
  const order = ['ymd', 'mdy', 'dmy', 'text'];
  for (const f of order) {
    if (vals.every((v) => parseDateWithFormat(v, f))) return f;
  }
  return 'ymd';
}
