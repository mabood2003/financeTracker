import { addDays, addMonths, currentMonth, daysBetween, lastMonths, monthKey, monthsBetween, parseISO, shiftMonth, todayISO } from './dates.js';
import { ACCOUNT_TYPES, ASSET_CLASSES, ASSET_FIELDS, FREQUENCIES, LIABILITY_FIELDS, LOAN_KINDS, isLiability } from './defaults.js';

let idCounter = 0;
export function uid(prefix = 'id') {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- Monthly totals ----------

/**
 * Income / expense totals for a month. Transfers are neutral and never counted.
 * `throughDay` limits to days <= N (used for fair month-to-date comparisons).
 */
export function monthTotals(transactions, mk, throughDay) {
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.date.slice(0, 7) !== mk) continue;
    if (throughDay && Number(t.date.slice(8, 10)) > throughDay) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  }
  const net = income - expense;
  return { income, expense, net, rate: income > 0 ? (net / income) * 100 : null };
}

/** Totals for every month in one pass: Map<mk, {income, expense}>. */
export function totalsByMonth(transactions) {
  const map = new Map();
  for (const t of transactions) {
    if (t.type === 'transfer') continue;
    const mk = t.date.slice(0, 7);
    const row = map.get(mk) || { income: 0, expense: 0 };
    if (t.type === 'income') row.income += t.amount;
    else row.expense += t.amount;
    map.set(mk, row);
  }
  return map;
}

export function cashFlowSeries(transactions, endMk, count) {
  const map = totalsByMonth(transactions);
  return lastMonths(endMk, count).map((mk) => {
    const r = map.get(mk) || { income: 0, expense: 0 };
    return { month: mk, income: r.income, expense: r.expense, net: r.income - r.expense };
  });
}

/** Expense spend per category for one month: Map<categoryId, amount>. */
export function spendByCategory(transactions, mk) {
  const map = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense' || t.date.slice(0, 7) !== mk) continue;
    const key = t.categoryId || 'uncategorized';
    map.set(key, (map.get(key) || 0) + t.amount);
  }
  return map;
}

/** Expense spend per category per month: Map<mk, Map<catId, amount>>. */
export function spendMatrix(transactions) {
  const out = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const mk = t.date.slice(0, 7);
    if (!out.has(mk)) out.set(mk, new Map());
    const m = out.get(mk);
    const key = t.categoryId || 'uncategorized';
    m.set(key, (m.get(key) || 0) + t.amount);
  }
  return out;
}

/** Percent change; null when there's no meaningful base. */
export function pctChange(current, previous) {
  if (previous == null || current == null) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/**
 * Compare a month with the one before. For the in-progress current month the
 * comparison uses the same day-of-month window, so a half-finished December
 * isn't compared against a full November.
 */
export function monthComparison(transactions, mk) {
  const isCurrent = mk === currentMonth();
  const day = isCurrent ? Number(todayISO().slice(8, 10)) : undefined;
  const cur = monthTotals(transactions, mk);
  const prevFull = monthTotals(transactions, shiftMonth(mk, -1));
  const prev = isCurrent ? monthTotals(transactions, shiftMonth(mk, -1), day) : prevFull;
  const curWindow = isCurrent ? monthTotals(transactions, mk, day) : cur;
  return { cur, prev, prevFull, curWindow, isCurrent, day };
}

// ---------- Budgets ----------

/**
 * Effective budget for a category in a month, including rolled-over leftovers.
 * Leftover carries forward only while positive (overspending doesn't create debt).
 */
export function effectiveBudget(category, mk, matrix) {
  const base = Number(category.budget) || 0;
  if (!category.rollover || !category.rolloverStart || mk <= category.rolloverStart) {
    return { budget: base, carry: 0, total: base };
  }
  let carry = 0;
  let m = category.rolloverStart;
  let guard = 0;
  while (m < mk && guard++ < 600) {
    const spent = matrix.get(m)?.get(category.id) || 0;
    carry = Math.max(0, base + carry - spent);
    m = shiftMonth(m, 1);
  }
  return { budget: base, carry, total: base + carry };
}

export function budgetStatus(pct) {
  if (pct >= 100) return 'over';
  if (pct >= 75) return 'warn';
  return 'ok';
}

export function budgetRows(categories, mk, matrix) {
  const spend = matrix.get(mk) || new Map();
  return categories
    .filter((c) => c.type === 'expense')
    .map((c) => {
      const eb = effectiveBudget(c, mk, matrix);
      const spent = spend.get(c.id) || 0;
      const pct = eb.total > 0 ? (spent / eb.total) * 100 : spent > 0 ? Infinity : 0;
      return { category: c, ...eb, spent, remaining: eb.total - spent, pct, status: eb.total > 0 ? budgetStatus(pct) : 'none' };
    });
}

// ---------- Recurring ----------

export function nextOccurrence(iso, frequency, anchorDay) {
  switch (frequency) {
    case 'weekly': return addDays(iso, 7);
    case 'biweekly': return addDays(iso, 14);
    case 'quarterly': return addMonths(iso, 3, anchorDay);
    case 'annual': return addMonths(iso, 12, anchorDay);
    default: return addMonths(iso, 1, anchorDay);
  }
}

export function monthlyCost(bill) {
  const f = FREQUENCIES.find((x) => x.id === bill.frequency) || FREQUENCIES[2];
  return (Number(bill.amount) || 0) * f.perMonth;
}

/** Occurrences from each active bill's next due date through `today + days`. Overdue ones included. */
export function upcomingOccurrences(bills, days = 14, today = todayISO()) {
  const horizon = addDays(today, days);
  const out = [];
  for (const b of bills) {
    if (b.paused || !b.nextDue) continue;
    let d = b.nextDue;
    let i = 0;
    while (d <= horizon && i++ < 60) {
      out.push({ bill: b, date: d, isNext: i === 1, overdue: d < today, daysAway: daysBetween(today, d) });
      d = nextOccurrence(d, b.frequency, b.anchorDay);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Goals ----------

export function goalProjection(goal, today = todayISO()) {
  const target = Number(goal.target) || 0;
  const saved = Number(goal.saved) || 0;
  const remaining = Math.max(0, target - saved);
  const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;
  const done = target > 0 && saved >= target;
  let monthsLeft = null;
  let required = null;
  let pastDue = false;
  if (goal.targetDate) {
    const days = daysBetween(today, goal.targetDate);
    pastDue = days < 0 && !done;
    monthsLeft = Math.max(0, days / (365.25 / 12));
    required = done ? 0 : monthsLeft >= 1 ? remaining / monthsLeft : remaining;
  }
  // Average monthly contribution over the last 3 months, from the contribution log.
  const since = addDays(today, -91);
  const recent = (goal.contributions || []).filter((c) => c.date >= since).reduce((s, c) => s + c.amount, 0);
  const avgMonthly = recent / 3;
  let pace = 'none';
  if (done) pace = 'done';
  else if (pastDue) pace = 'late';
  else if (required != null && (goal.contributions || []).length) pace = avgMonthly >= required * 0.98 ? 'on' : 'behind';
  return { target, saved, remaining, pct, done, monthsLeft, required, pastDue, avgMonthly, pace };
}

// ---------- Net worth ----------

export function snapshotTotals(s) {
  const assets = ASSET_FIELDS.reduce((sum, f) => sum + (Number(s.assets?.[f.key]) || 0), 0);
  const liabilities = LIABILITY_FIELDS.reduce((sum, f) => sum + (Number(s.liabilities?.[f.key]) || 0), 0);
  return { totalAssets: assets, totalLiabilities: liabilities, net: assets - liabilities };
}

export function sortedSnapshots(netWorth) {
  return [...netWorth].sort((a, b) => a.date.localeCompare(b.date));
}

/** Latest snapshot on/before end of month `mk`, and the one before it. */
export function netWorthAt(netWorth, mk) {
  const end = `${mk}-31`;
  const list = sortedSnapshots(netWorth).filter((s) => s.date <= end);
  const latest = list[list.length - 1];
  const prev = list[list.length - 2];
  return {
    latest: latest ? { ...latest, ...snapshotTotals(latest) } : null,
    prev: prev ? { ...prev, ...snapshotTotals(prev) } : null,
  };
}

// ---------- Account balances ----------

/** How a transaction moves an account's balance (positive = balance goes up). Liabilities track amount owed. */
export function txEffect(t, acc) {
  let e = 0;
  if (t.type === 'income' && t.account === acc.id) e = t.amount;
  else if (t.type === 'expense' && t.account === acc.id) e = -t.amount;
  else if (t.type === 'transfer') {
    if (t.account === acc.id) e -= t.amount;
    if (t.toAccount === acc.id) e += t.amount;
  }
  return isLiability(acc) ? -e : e;
}

/**
 * Current balance = the balance you last entered + transactions logged after that moment
 * (when "update from transactions" is on). Same-day transactions count only if added after the update.
 */
export function accountBalance(acc, transactions) {
  const base = Number(acc.balance) || 0;
  if (acc.trackTransactions === false || !acc.balanceDate) return { balance: base, delta: 0, count: 0 };
  let delta = 0;
  let count = 0;
  for (const t of transactions) {
    if (t.account !== acc.id && t.toAccount !== acc.id) continue;
    if (t.date < acc.balanceDate) continue;
    if (t.date === acc.balanceDate && !((t.createdAt || 0) > (acc.balanceSetAt || 0))) continue;
    const e = txEffect(t, acc);
    if (e) { delta += e; count++; }
  }
  return { balance: Math.round((base + delta) * 100) / 100, delta, count };
}

/** Which net-worth snapshot field an account rolls into. */
export function accountNetWorthField(acc) {
  if (acc.type === 'investment') return { TFSA: 'tfsa', RRSP: 'rrsp', FHSA: 'fhsa' }[acc.registered] || 'brokerage';
  if (acc.type === 'loan') return LOAN_KINDS.find((k) => k.id === acc.loanKind)?.nw || 'otherLiabilities';
  return ACCOUNT_TYPES.find((t) => t.id === acc.type)?.nw || 'otherAssets';
}

/** Build snapshot assets/liabilities from current account balances (archived accounts excluded). */
export function accountsToSnapshot(accounts, transactions) {
  const assets = Object.fromEntries(ASSET_FIELDS.map((f) => [f.key, 0]));
  const liabilities = Object.fromEntries(LIABILITY_FIELDS.map((f) => [f.key, 0]));
  for (const a of accounts) {
    if (a.archived) continue;
    const { balance } = accountBalance(a, transactions);
    const field = accountNetWorthField(a);
    if (isLiability(a)) liabilities[field] = Math.round(((liabilities[field] || 0) + balance) * 100) / 100;
    else assets[field] = Math.round(((assets[field] || 0) + balance) * 100) / 100;
  }
  return { assets, liabilities };
}

// ---------- Investments ----------

/**
 * Holdings breakdown for one investment account. `balance` is the account's live balance;
 * whatever holdings don't cover is shown as cash.
 */
export function holdingsSummary(acc, balance) {
  const holdings = (acc.holdings || []).filter((h) => h.value > 0 || h.units);
  const invested = holdings.reduce((s, h) => s + (Number(h.value) || 0), 0);
  const withCost = holdings.filter((h) => h.bookCost != null && h.bookCost > 0);
  const costBasis = withCost.reduce((s, h) => s + h.bookCost, 0);
  const costValue = withCost.reduce((s, h) => s + h.value, 0);
  const gain = withCost.length ? costValue - costBasis : null;
  const cash = holdings.length ? Math.round((balance - invested) * 100) / 100 : 0;
  return {
    holdings,
    invested,
    cash,
    costBasis: withCost.length ? costBasis : null,
    gain,
    gainPct: gain != null && costBasis > 0 ? (gain / costBasis) * 100 : null,
    costCoverage: holdings.length ? withCost.length / holdings.length : 0,
  };
}

/** Group { assetClass, value } items by asset class. Sorted by value. */
export function allocationByClass(items) {
  const map = new Map();
  for (const { assetClass, value } of items) {
    if (!(value > 0)) continue;
    const k = ASSET_CLASSES.some((c) => c.id === assetClass) ? assetClass : 'other';
    map.set(k, (map.get(k) || 0) + value);
  }
  const total = [...map.values()].reduce((s, v) => s + v, 0);
  return ASSET_CLASSES.filter((c) => map.has(c.id))
    .map((c) => ({ ...c, value: map.get(c.id), pct: total ? (map.get(c.id) / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
}

/** Allocation items for one account: its holdings plus leftover cash. */
export function accountAllocationItems(summary) {
  const items = summary.holdings.map((h) => ({ assetClass: h.assetClass, value: h.value }));
  if (summary.cash > 0) items.push({ assetClass: 'cash', value: summary.cash });
  return items;
}

/** All active investment accounts combined. Holdings with the same symbol merge. */
export function portfolioSummary(accounts, transactions) {
  const accs = accounts.filter((a) => a.type === 'investment' && !a.archived);
  const rows = accs.map((a) => {
    const { balance } = accountBalance(a, transactions);
    return { acc: a, balance, ...holdingsSummary(a, balance) };
  });
  const items = [];
  const bySymbol = new Map();
  let untracked = 0;
  for (const r of rows) {
    if (!r.holdings.length) { untracked += r.balance; continue; }
    items.push(...accountAllocationItems(r));
    for (const h of r.holdings) {
      const key = h.symbol || h.name.toUpperCase();
      const cur = bySymbol.get(key) || { key, symbol: h.symbol, name: h.name, assetClass: h.assetClass, value: 0, accounts: [] };
      cur.value += h.value;
      if (!cur.accounts.includes(r.acc.id)) cur.accounts.push(r.acc.id);
      bySymbol.set(key, cur);
    }
  }
  const gainRows = rows.filter((r) => r.gain != null);
  return {
    rows,
    total: rows.reduce((s, r) => s + r.balance, 0),
    untracked,
    allocation: allocationByClass(items),
    topHoldings: [...bySymbol.values()].sort((a, b) => b.value - a.value),
    gain: gainRows.length ? gainRows.reduce((s, r) => s + r.gain, 0) : null,
    costBasis: gainRows.length ? gainRows.reduce((s, r) => s + r.costBasis, 0) : null,
  };
}

// ---------- Net worth goal ----------

const INVESTED_FIELDS = ['tfsa', 'rrsp', 'fhsa', 'brokerage'];

/** Today's net worth: live account balances when any are set, else the latest snapshot. */
export function currentNetWorth(data) {
  const live = data.accounts.some((a) => a.balanceDate && !a.archived);
  if (live) {
    const snap = accountsToSnapshot(data.accounts, data.transactions);
    const t = snapshotTotals(snap);
    const invested = INVESTED_FIELDS.reduce((s, k) => s + (snap.assets[k] || 0), 0);
    return { value: t.net, invested, assets: t.totalAssets, liabilities: t.totalLiabilities, source: 'accounts', asOf: todayISO() };
  }
  const last = sortedSnapshots(data.netWorth).pop();
  if (!last) return null;
  const t = snapshotTotals(last);
  const invested = INVESTED_FIELDS.reduce((s, k) => s + (Number(last.assets?.[k]) || 0), 0);
  return { value: t.net, invested, assets: t.totalAssets, liabilities: t.totalLiabilities, source: 'snapshot', asOf: last.date };
}

/** Average income − expenses over the last `n` complete months that have any data. */
export function averageMonthlySavings(transactions, n = 3) {
  const map = totalsByMonth(transactions);
  const months = lastMonths(shiftMonth(currentMonth(), -1), n).filter((mk) => map.has(mk));
  if (!months.length) return null;
  const sum = months.reduce((a, mk) => ({ income: a.income + map.get(mk).income, expense: a.expense + map.get(mk).expense }), { income: 0, expense: 0 });
  return { savings: (sum.income - sum.expense) / months.length, income: sum.income / months.length, expense: sum.expense / months.length, months: months.length };
}

/** Average monthly net-worth change from snapshots over roughly the last year. */
export function snapshotTrend(netWorth) {
  const list = sortedSnapshots(netWorth);
  if (list.length < 2) return null;
  const last = list[list.length - 1];
  const first = list.find((s) => s.date >= addDays(last.date, -366)) || list[0];
  const days = daysBetween(first.date, last.date);
  if (days < 45) return null;
  return { perMonth: ((snapshotTotals(last).net - snapshotTotals(first).net) / days) * 30.4375, from: first.date, to: last.date };
}

export const monthlyRate = (annualPct) => Math.pow(1 + (Number(annualPct) || 0) / 100, 1 / 12) - 1;
const annuity = (r, k) => (r ? (Math.pow(1 + r, k) - 1) / r : k);

/**
 * Plan for reaching a net worth target. Investments grow at `annualReturn`, and the amount
 * you add each month is assumed to be invested at the same rate. Everything else
 * (cash, property, debts) is held flat.
 */
export function netWorthPlan({ current, invested = 0, target, targetDate, annualReturn = 0, pace = null, today = todayISO() }) {
  const r = monthlyRate(annualReturn);
  const months = Math.max(1, Math.round(daysBetween(today, targetDate) / 30.4375));
  const inv = Math.max(0, invested);
  const rest = current - inv;
  const valueAt = (k, pmt) => rest + inv * Math.pow(1 + r, k) + pmt * annuity(r, k);
  const requiredFor = (k) => Math.max(0, (target - valueAt(k, 0)) / annuity(r, k));
  const required = requiredFor(months);
  const reached = current >= target;
  const startMk = monthKey(today);

  // When would the current pace get there? (capped at 50 years)
  let paceReach = null;
  if (pace != null && !reached) {
    for (let k = 1; k <= 600; k++) if (valueAt(k, pace) >= target) { paceReach = k; break; }
  }
  const path = (pmt, len) => Array.from({ length: len + 1 }, (_, k) => ({ mk: shiftMonth(startMk, k), value: valueAt(k, pmt) }));
  return {
    months,
    required,
    reached,
    growthExisting: inv * (Math.pow(1 + r, months) - 1),
    contributions: required * months,
    growthOnContributions: required * (annuity(r, months) - months),
    gap: target - current,
    pace,
    paceValueAtTarget: pace != null ? valueAt(months, pace) : null,
    paceReachMonths: paceReach,
    paceReachMk: paceReach != null ? shiftMonth(startMk, paceReach) : null,
    shortfall: pace != null ? required - pace : null,
    valueAt,
    requiredFor,
    planPath: path(required, months),
  };
}

// ---------- Registered accounts ----------

export function registeredContributions(transactions, year) {
  const out = { TFSA: [], RRSP: [], FHSA: [] };
  for (const t of transactions) {
    if (!t.registered || !out[t.registered] || t.date.slice(0, 4) !== String(year)) continue;
    out[t.registered].push(t);
  }
  return out;
}

// ---------- Auto-categorization ----------

export function normalizeMerchant(desc) {
  return String(desc || '')
    .toUpperCase()
    .replace(/[#*]\s*\d+/g, ' ')
    .replace(/\d{3,}/g, ' ')
    .replace(/[^A-Z&' ]+/g, ' ')
    .replace(/\b(POS|PURCHASE|DEBIT|CREDIT|VISA|MC|INTERAC|E-TRANSFER|PREAUTHORIZED|PAYMENT|THE)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 2)
    .join(' ');
}

/**
 * Suggest a category for a description: explicit rules first (longest pattern wins),
 * then the most recent transaction with the same normalized merchant.
 * Returns { categoryId, source: 'rule'|'history' } or null.
 */
export function suggestCategory(description, { rules, transactions, type, categories }) {
  const desc = String(description || '').toUpperCase();
  if (!desc.trim()) return null;
  const allowed = (id) => {
    const c = categories.find((x) => x.id === id);
    return c && (!type || type === 'transfer' || c.type === type);
  };
  const hits = rules
    .filter((r) => r.pattern && desc.includes(r.pattern.toUpperCase()) && allowed(r.categoryId))
    .sort((a, b) => b.pattern.length - a.pattern.length);
  if (hits.length) return { categoryId: hits[0].categoryId, source: 'rule', rule: hits[0] };
  const key = normalizeMerchant(description);
  if (!key) return null;
  let best = null;
  for (const t of transactions) {
    if (!t.categoryId || t.type === 'transfer' || !allowed(t.categoryId)) continue;
    if (normalizeMerchant(t.description) !== key) continue;
    if (!best || t.date > best.date) best = t;
  }
  return best ? { categoryId: best.categoryId, source: 'history' } : null;
}

// ---------- Duplicate detection ----------

function tokenSimilarity(a, b) {
  const ta = new Set(String(a).toUpperCase().split(/[^A-Z0-9]+/).filter((x) => x.length > 1));
  const tb = new Set(String(b).toUpperCase().split(/[^A-Z0-9]+/).filter((x) => x.length > 1));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const x of ta) if (tb.has(x)) inter++;
  return inter / Math.min(ta.size, tb.size);
}

/**
 * For each candidate { date, amount, type, description } return
 * 'exact' | 'likely' | 'possible' | null against existing transactions.
 */
export function findDuplicates(candidates, existing) {
  const byAmount = new Map();
  for (const t of existing) {
    const k = `${t.type}|${Math.abs(t.amount).toFixed(2)}`;
    if (!byAmount.has(k)) byAmount.set(k, []);
    byAmount.get(k).push(t);
  }
  return candidates.map((c) => {
    if (!c.date || c.amount == null) return null;
    const pool = byAmount.get(`${c.type}|${Math.abs(c.amount).toFixed(2)}`) || [];
    let level = null;
    for (const t of pool) {
      const dd = Math.abs(daysBetween(t.date, c.date));
      if (dd > 3) continue;
      const sim = tokenSimilarity(t.description, c.description);
      if (dd === 0 && sim >= 0.99) return 'exact';
      if (dd <= 1 && sim >= 0.5) level = 'likely';
      else if (!level) level = 'possible';
    }
    return level;
  });
}

// ---------- Insights ----------

export function spendingInsights({ transactions, categories, mk, currencyFmt }) {
  const insights = [];
  const matrix = spendMatrix(transactions);
  const cur = matrix.get(mk) || new Map();
  const prior = [1, 2, 3].map((i) => matrix.get(shiftMonth(mk, -i)) || new Map());
  const hasHistory = prior.some((m) => m.size);
  const isCurrent = mk === currentMonth();
  const today = todayISO();
  const dayOfMonth = Number(today.slice(8, 10));
  const [y, m] = mk.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  const catName = (id) => categories.find((c) => c.id === id)?.name || 'Uncategorized';

  // For the in-progress month, compare against the same day-window of prior months
  // (so rent paid on the 1st doesn't look like a 300% spike on the 9th).
  const windowSpend = (mkey, throughDay) => {
    const out = new Map();
    for (const t of transactions) {
      if (t.type !== 'expense' || t.date.slice(0, 7) !== mkey) continue;
      if (throughDay && Number(t.date.slice(8, 10)) > throughDay) continue;
      const k = t.categoryId || 'uncategorized';
      out.set(k, (out.get(k) || 0) + t.amount);
    }
    return out;
  };
  const day = isCurrent ? dayOfMonth : undefined;
  const priorWindow = [1, 2, 3].map((i) => (isCurrent ? windowSpend(shiftMonth(mk, -i), day) : prior[i - 1]));

  // Category vs 3-month average.
  if (hasHistory) {
    const changes = [];
    const ids = new Set([...cur.keys(), ...priorWindow.flatMap((p) => [...p.keys()])]);
    for (const id of ids) {
      const avg = priorWindow.reduce((s, p) => s + (p.get(id) || 0), 0) / 3;
      const now = cur.get(id) || 0;
      const diff = now - avg;
      if (avg > 40 && Math.abs(diff) > 50 && Math.abs(diff / avg) > 0.25) changes.push({ id, avg, now, diff, pct: (diff / avg) * 100 });
    }
    changes.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    for (const c of changes.slice(0, 2)) {
      insights.push({
        kind: c.diff > 0 ? 'up' : 'down',
        title: `${catName(c.id)} ${c.diff > 0 ? 'up' : 'down'} ${Math.abs(c.pct).toFixed(0)}% vs. your 3-month average`,
        detail: isCurrent
          ? `${currencyFmt(c.now)} so far vs. a typical ${currencyFmt(c.avg)} by day ${dayOfMonth}.`
          : `Spent ${currencyFmt(c.now)} vs. a typical ${currencyFmt(c.avg)}.`,
      });
    }
  }

  // Month-end projection: spent so far + what you typically spend in the rest of the month.
  if (isCurrent && dayOfMonth < dim && hasHistory) {
    const spent = [...cur.values()].reduce((s, v) => s + v, 0);
    const sum = (m) => [...m.values()].reduce((s, v) => s + v, 0);
    const restAvg = [0, 1, 2].reduce((s, i) => s + Math.max(0, sum(prior[i]) - sum(priorWindow[i])), 0) / 3;
    const projected = spent + restAvg;
    const typical = prior.reduce((s, p) => s + sum(p), 0) / 3;
    if (projected > 0) {
      const delta = typical ? ((projected - typical) / typical) * 100 : 0;
      insights.push({
        kind: delta > 10 ? 'up' : delta < -10 ? 'down' : 'info',
        title: `Projected month-end spending: ${currencyFmt(projected)}`,
        detail: `${currencyFmt(spent)} spent so far, plus what you usually spend after day ${dayOfMonth}. Typical month: ${currencyFmt(typical)}.`,
      });
    }
  }

  // Top merchants.
  const merchants = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense' || t.date.slice(0, 7) !== mk) continue;
    if (t.recurringId || (t.tags || []).includes('recurring')) continue; // fixed bills aren't interesting here
    const k = normalizeMerchant(t.description) || t.description;
    const row = merchants.get(k) || { name: t.description, total: 0, count: 0 };
    row.total += t.amount;
    row.count++;
    merchants.set(k, row);
  }
  const top = [...merchants.values()].sort((a, b) => b.total - a.total).slice(0, 3);
  if (top.length) {
    insights.push({
      kind: 'info',
      title: `Top discretionary merchant: ${top[0].name}`,
      detail: top.map((t) => `${t.name} ${currencyFmt(t.total)}${t.count > 1 ? ` (${t.count}×)` : ''}`).join(' · '),
    });
  }

  // Largest single expense.
  const biggest = transactions
    .filter((t) => t.type === 'expense' && t.date.slice(0, 7) === mk)
    .sort((a, b) => b.amount - a.amount)[0];
  if (biggest && biggest.categoryId !== 'cat-housing') {
    insights.push({ kind: 'info', title: `Largest purchase: ${currencyFmt(biggest.amount)}`, detail: `${biggest.description} · ${catName(biggest.categoryId)}` });
  }

  // Savings-rate trend over 3 months.
  const rates = [0, 1, 2].map((i) => monthTotals(transactions, shiftMonth(mk, -i - (isCurrent ? 1 : 0))).rate).filter((r) => r != null);
  if (rates.length === 3) {
    const avg = rates.reduce((s, r) => s + r, 0) / 3;
    insights.push({
      kind: avg >= 20 ? 'good' : avg < 5 ? 'up' : 'info',
      title: `Average savings rate ${avg.toFixed(0)}% over the last 3 full months`,
      detail: avg >= 20 ? 'Above the common 20% benchmark — nice work.' : 'A common benchmark is 20% of take-home income.',
    });
  }
  return insights.slice(0, 5);
}

export function monthsUntil(iso) {
  return monthsBetween(monthKey(todayISO()), monthKey(iso));
}

export { parseISO };
