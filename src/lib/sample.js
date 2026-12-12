import { addDays, addMonths, currentMonth, daysInMonth, shiftMonth, todayISO } from './dates.js';
import { round2 } from './format.js';
import { accountsToSnapshot, snapshotTotals } from './finance.js';

// Deterministic PRNG so sample data looks the same on every load.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let seq = 0;
const sid = (p) => `${p}-sample-${(seq++).toString(36)}`;

export const SAMPLE_BUDGETS = {
  'cat-housing': 1900,
  'cat-groceries': 650,
  'cat-dining': 320,
  'cat-transport': 280,
  'cat-utilities': 260,
  'cat-subscriptions': 90,
  'cat-entertainment': 150,
  'cat-health': 120,
  'cat-shopping': 300,
  'cat-other': 100,
};

/** Build ~13 months of realistic Canadian household data ending today. All records carry `sample: true`. */
export function buildSampleData(existing) {
  seq = 0;
  const rnd = mulberry32(20261209);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const between = (lo, hi) => round2(lo + rnd() * (hi - lo));
  const today = todayISO();
  const endMk = currentMonth();
  const startMk = shiftMonth(endMk, -12);
  // Accounts across several institutions.
  const A = {
    chq: 'acc-sample-td-chq', hisa: 'acc-sample-eq-hisa', amex: 'acc-sample-amex', visa: 'acc-sample-td-visa',
    tfsa: 'acc-sample-ws-tfsa', fhsa: 'acc-sample-ws-fhsa', rrsp: 'acc-sample-rbc-rrsp', nonreg: 'acc-sample-ws-nonreg',
    student: 'acc-sample-nslsc', car: 'acc-sample-car-loan', carAsset: 'acc-sample-car',
  };
  const anchor = addDays(today, -4);
  const acct = (id, name, institution, type, balance, extra = {}) => ({
    id, name, institution, type, balance, balanceDate: anchor, balanceSetAt: 0, trackTransactions: true, limit: null, registered: '', loanKind: '', archived: false, sample: true, ...extra,
  });
  const accounts = [
    acct(A.chq, 'Everyday Chequing', 'TD', 'chequing', 3850),
    acct(A.hisa, 'Savings Plus', 'EQ Bank', 'savings', 11200),
    acct(A.amex, 'Cobalt Card', 'American Express', 'credit', 842.17, { limit: 10000 }),
    acct(A.visa, 'Aeroplan Visa Infinite', 'TD', 'credit', 415.6, { limit: 7500 }),
    acct(A.tfsa, 'TFSA', 'Wealthsimple', 'investment', 29940, { registered: 'TFSA', trackTransactions: false }),
    acct(A.fhsa, 'FHSA', 'Wealthsimple', 'investment', 6600, { registered: 'FHSA', trackTransactions: false }),
    acct(A.rrsp, 'Group RRSP', 'RBC', 'investment', 22850, { registered: 'RRSP', trackTransactions: false }),
    acct(A.nonreg, 'Personal (non-registered)', 'Wealthsimple', 'investment', 7020, { trackTransactions: false }),
    acct(A.student, 'Canada Student Loan', 'NSLSC', 'loan', 13200, { loanKind: 'student', trackTransactions: false }),
    acct(A.car, 'Auto Loan', 'RBC', 'loan', 4400, { loanKind: 'car', trackTransactions: false }),
    acct(A.carAsset, '2019 Mazda 3', '', 'asset', 8600, { trackTransactions: false }),
  ];

  // Holdings for the investment accounts; each account's balance = holdings + cash.
  const h = (symbol, name, assetClass, units, price, bookCost) => ({ id: sid('h'), symbol, name, assetClass, units, price, value: round2(units * price), bookCost });
  const m = (name, assetClass, value, bookCost) => ({ id: sid('h'), symbol: '', name, assetClass, units: null, price: null, value, bookCost });
  const HOLDINGS = {
    [A.tfsa]: { cash: 1569.6, list: [
      h('XEQT', 'iShares Core Equity ETF Portfolio', 'all-in-one', 410, 36.12, 12500),
      h('VFV', 'Vanguard S&P 500 Index ETF', 'us-equity', 78, 152.4, 9200),
      h('XIC', 'iShares Core S&P/TSX Capped Composite', 'ca-equity', 40, 41.05, 1480),
      h('ZAG', 'BMO Aggregate Bond Index ETF', 'bonds', 0, 13.95, null),
    ] },
    [A.fhsa]: { cash: 1182, list: [h('XEQT', 'iShares Core Equity ETF Portfolio', 'all-in-one', 150, 36.12, 5000)] },
    [A.rrsp]: { cash: 0, list: [
      m('RBC Global Equity Fund', 'intl-equity', 9310, 8100),
      m('RBC Canadian Equity Fund', 'ca-equity', 6855, 5900),
      m('RBC U.S. Equity Fund', 'us-equity', 4400, 3600),
      m('RBC Bond Fund', 'bonds', 2285, 2400),
    ] },
    [A.nonreg]: { cash: 228.6, list: [
      h('SHOP', 'Shopify Inc.', 'ca-equity', 18, 152.3, 1900),
      h('BTC', 'Bitcoin', 'crypto', 0.03, 135000, 2600),
    ] },
  };
  for (const a of accounts) {
    const spec = HOLDINGS[a.id];
    if (!spec) continue;
    a.holdings = spec.list.filter((x) => x.value > 0);
    a.holdingsDate = anchor;
    a.balance = round2(a.holdings.reduce((s, x) => s + x.value, 0) + spec.cash);
  }

  const tx = [];
  const add = (date, type, amount, categoryId, description, account = A.visa, extra = {}) => {
    if (date > today) return;
    tx.push({ id: sid('tx'), date, type, amount: round2(amount), categoryId: type === 'transfer' ? null : categoryId, description, account, toAccount: null, registered: '', tags: [], notes: '', sample: true, ...extra });
  };

  for (let i = 0; i <= 12; i++) {
    const mk = shiftMonth(startMk, i);
    const [y, m] = mk.split('-').map(Number);
    const dim = daysInMonth(y, m - 1);
    const day = (d) => `${mk}-${String(Math.min(d, dim)).padStart(2, '0')}`;
    const monthIdx = m - 1;
    const raise = i >= 7 ? 1.04 : 1; // a raise partway through the year

    // Income: semi-monthly salary, occasional freelance, quarterly dividends.
    add(day(5), 'income', 2685 * raise, 'cat-salary', 'Payroll Deposit — Maple Tech Inc.', A.chq);
    add(day(20), 'income', 2685 * raise, 'cat-salary', 'Payroll Deposit — Maple Tech Inc.', A.chq);
    if (rnd() < 0.4) add(day(5 + Math.floor(rnd() * 18)), 'income', between(350, 1200), 'cat-other-income', 'Freelance design — e-Transfer', A.chq);
    if ([2, 5, 8, 11].includes(monthIdx)) add(day(28), 'income', between(140, 210), 'cat-investments', 'Dividend — XEQT', A.nonreg);
    if (monthIdx === 3) add(day(22), 'income', 1240, 'cat-other-income', 'CRA Tax Refund', A.chq);

    // Housing & fixed bills
    add(day(1), 'expense', 1850, 'cat-housing', 'Rent — Parkview Apartments', A.chq, { tags: ['recurring'] });
    add(day(3), 'expense', 32.5, 'cat-housing', 'Tenant Insurance — Square One', A.chq, { tags: ['recurring'] });
    add(day(8), 'expense', 85, 'cat-utilities', 'Rogers Internet', A.amex, { tags: ['recurring'] });
    add(day(12), 'expense', 55, 'cat-utilities', 'Fido Mobile', A.amex, { tags: ['recurring'] });
    const winter = [0, 1, 2, 10, 11].includes(monthIdx);
    add(day(18), 'expense', between(winter ? 75 : 45, winter ? 110 : 70), 'cat-utilities', 'Toronto Hydro', A.chq);
    add(day(20), 'expense', between(winter ? 90 : 25, winter ? 140 : 45), 'cat-utilities', 'Enbridge Gas', A.chq);

    // Subscriptions
    add(day(4), 'expense', 18.99, 'cat-subscriptions', 'Netflix', A.amex, { tags: ['recurring'] });
    add(day(9), 'expense', 11.99, 'cat-subscriptions', 'Spotify Premium', A.amex, { tags: ['recurring'] });
    add(day(14), 'expense', 3.99, 'cat-subscriptions', 'Apple iCloud+', A.amex, { tags: ['recurring'] });
    add(day(2), 'expense', 54.99, 'cat-health', 'GoodLife Fitness', A.amex, { tags: ['recurring'] });
    if (monthIdx === 6) add(day(15), 'expense', 99, 'cat-subscriptions', 'Amazon Prime Annual', A.amex, { tags: ['recurring'] });

    // Groceries: weekly-ish
    for (let d = 2; d <= dim; d += 6 + Math.floor(rnd() * 3)) {
      add(day(d), 'expense', between(68, 165), 'cat-groceries', pick(['Loblaws', 'No Frills', 'Metro', 'Farm Boy', 'Costco Wholesale']), pick([A.amex, A.amex, A.chq]));
    }
    // Dining
    const dineCount = 5 + Math.floor(rnd() * 5) + (monthIdx === 11 ? 3 : 0);
    for (let k = 0; k < dineCount; k++) {
      const place = pick(['Tim Hortons', 'Starbucks', 'Uber Eats', 'Pai Northern Thai', 'Burrito Boyz', 'DoorDash', 'Pizza Pizza', 'The Keg']);
      const amt = place === 'The Keg' ? between(90, 160) : place.match(/Tim|Starbucks/) ? between(4, 14) : between(22, 58);
      add(day(1 + Math.floor(rnd() * dim)), 'expense', amt, 'cat-dining', place, A.amex);
    }
    // Transport
    add(day(1), 'expense', 156, 'cat-transport', 'PRESTO Monthly Pass', A.amex, { tags: ['recurring'] });
    for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) add(day(1 + Math.floor(rnd() * dim)), 'expense', between(12, 32), 'cat-transport', pick(['Uber', 'Lyft', 'Green P Parking']));
    if (rnd() < 0.5) add(day(10 + Math.floor(rnd() * 10)), 'expense', between(55, 75), 'cat-transport', 'Petro-Canada');
    // Entertainment
    for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) add(day(1 + Math.floor(rnd() * dim)), 'expense', between(15, 85), 'cat-entertainment', pick(['Cineplex', 'Ticketmaster', 'Steam', 'Indigo Books', 'Bowlero']));
    // Health
    if (rnd() < 0.7) add(day(1 + Math.floor(rnd() * dim)), 'expense', between(12, 65), 'cat-health', 'Shoppers Drug Mart');
    if (monthIdx === 4 || monthIdx === 10) add(day(16), 'expense', 180, 'cat-health', 'Dental Cleaning — Bloor Dental');
    // Shopping (holiday spike in Nov/Dec)
    const shopCount = 1 + Math.floor(rnd() * 3) + (monthIdx >= 10 ? 3 : 0);
    for (let k = 0; k < shopCount; k++) add(day(1 + Math.floor(rnd() * dim)), 'expense', between(20, monthIdx >= 10 ? 180 : 120), 'cat-shopping', pick(['Amazon.ca', 'Canadian Tire', 'Winners', 'Uniqlo', 'Best Buy', 'IKEA']));
    if (rnd() < 0.3) add(day(1 + Math.floor(rnd() * dim)), 'expense', between(15, 60), 'cat-other', pick(['Canada Post', 'ServiceOntario', 'Gift — e-Transfer']));

    // Transfers (neutral): savings, TFSA, credit card payoff
    add(day(16), 'transfer', 500, null, 'Auto-transfer to HISA', A.chq, { toAccount: A.hisa, tags: ['goal'] });
    add(day(16), 'transfer', 450, null, 'TFSA contribution — Wealthsimple', A.chq, { toAccount: A.tfsa, registered: 'TFSA' });
    if (monthIdx % 3 === 0) add(day(17), 'transfer', 600, null, 'FHSA contribution — Wealthsimple', A.chq, { toAccount: A.fhsa, registered: 'FHSA' });
    if (monthIdx === 1) add(day(25), 'transfer', 3000, null, 'RRSP contribution', A.chq, { toAccount: A.rrsp, registered: 'RRSP' });
    add(day(22), 'transfer', between(700, 1100), null, 'Amex payment', A.chq, { toAccount: A.amex });
    add(day(24), 'transfer', between(250, 450), null, 'TD Visa payment', A.chq, { toAccount: A.visa });
  }

  // Recurring bills, next due computed from today.
  const nextDay = (d) => {
    const mk = today.slice(0, 7);
    const candidate = `${mk}-${String(d).padStart(2, '0')}`;
    return candidate >= today ? candidate : addMonths(candidate, 1, d);
  };
  const bill = (name, amount, categoryId, frequency, nextDue, autoPay, account = A.amex) => ({
    id: sid('bill'), name, amount, categoryId, frequency, nextDue, anchorDay: Number(nextDue.slice(8, 10)), autoPay, account, paused: false, sample: true,
  });
  const recurring = [
    bill('Rent — Parkview Apartments', 1850, 'cat-housing', 'monthly', nextDay(1), true, A.chq),
    bill('Tenant Insurance', 32.5, 'cat-housing', 'monthly', nextDay(3), true, A.chq),
    bill('Rogers Internet', 85, 'cat-utilities', 'monthly', nextDay(8), true),
    bill('Fido Mobile', 55, 'cat-utilities', 'monthly', nextDay(12), true),
    bill('Netflix', 18.99, 'cat-subscriptions', 'monthly', nextDay(4), true),
    bill('Spotify Premium', 11.99, 'cat-subscriptions', 'monthly', nextDay(9), true),
    bill('Apple iCloud+', 3.99, 'cat-subscriptions', 'monthly', nextDay(14), true),
    bill('GoodLife Fitness', 54.99, 'cat-health', 'monthly', nextDay(2), false),
    bill('PRESTO Monthly Pass', 156, 'cat-transport', 'monthly', nextDay(1), false),
    bill('Amazon Prime', 99, 'cat-subscriptions', 'annual', addMonths(`${today.slice(0, 4)}-07-15`, today.slice(5) > '07-15' ? 12 : 0), true),
    bill('Car Share Membership', 12, 'cat-transport', 'weekly', addDays(today, 3), false),
    // One overdue manual bill to demo the overdue state.
    bill('Hydro bill (manual pay)', 92.4, 'cat-utilities', 'monthly', addDays(today, -2), false, A.chq),
  ];

  const year = today.slice(0, 4);
  const goals = [
    { id: sid('goal'), name: 'Emergency Fund', target: 15000, saved: 9200, targetDate: addMonths(today, 8), color: '#2a78d6', icon: 'shield', sample: true, contributions: [-80, -55, -25].map((d) => ({ date: addDays(today, d), amount: 750 })) },
    { id: sid('goal'), name: 'Japan Trip', target: 6000, saved: 2150, targetDate: addMonths(today, 10), color: '#e87ba4', icon: 'plane', sample: true, contributions: [-75, -45, -12].map((d) => ({ date: addDays(today, d), amount: 400 })) },
    { id: sid('goal'), name: 'Home Down Payment', target: 60000, saved: 18400, targetDate: addMonths(today, 36), color: '#1baf7a', icon: 'home', sample: true, contributions: [-85, -55, -25].map((d) => ({ date: addDays(today, d), amount: 1050 })) },
    { id: sid('goal'), name: 'New Laptop', target: 2200, saved: 2200, targetDate: addMonths(today, -1), color: '#6250d6', icon: 'laptop', sample: true, contributions: [] },
  ];

  // Monthly net-worth snapshots with steady growth + market noise.
  const netWorth = [];
  for (let i = 0; i <= 12; i++) {
    const mk = shiftMonth(startMk, i);
    const date = i === 12 ? today : `${mk}-${String(daysInMonth(+mk.slice(0, 4), +mk.slice(5) - 1)).padStart(2, '0')}`;
    const g = i / 12;
    const noise = () => 1 + (rnd() - 0.5) * 0.04;
    netWorth.push({
      id: sid('nw'), date, sample: true,
      assets: {
        cash: round2(3200 + rnd() * 1400),
        savings: round2(5200 + g * 6000),
        tfsa: round2((24500 + g * 5400) * noise()),
        rrsp: round2((18200 + g * 4600) * noise()),
        fhsa: round2(4000 + g * 2600),
        brokerage: round2((6100 + g * 900) * noise()),
        property: 0,
        otherAssets: 9500 - Math.round(g * 900), // car, depreciating
      },
      liabilities: {
        creditCards: round2(900 + rnd() * 900),
        studentLoans: round2(16800 - g * 3600),
        mortgage: 0,
        carLoan: round2(7400 - g * 3000),
        otherLiabilities: 0,
      },
    });
  }

  // Make today's snapshot match the account balances exactly.
  Object.assign(netWorth[netWorth.length - 1], accountsToSnapshot(accounts, tx));

  const rules = [
    { id: sid('rule'), pattern: 'LOBLAWS', categoryId: 'cat-groceries', sample: true },
    { id: sid('rule'), pattern: 'NO FRILLS', categoryId: 'cat-groceries', sample: true },
    { id: sid('rule'), pattern: 'TIM HORTONS', categoryId: 'cat-dining', sample: true },
    { id: sid('rule'), pattern: 'UBER EATS', categoryId: 'cat-dining', sample: true },
    { id: sid('rule'), pattern: 'PRESTO', categoryId: 'cat-transport', sample: true },
    { id: sid('rule'), pattern: 'NETFLIX', categoryId: 'cat-subscriptions', sample: true },
  ];

  const sampleBudgetIds = [];
  const categories = existing.categories.map((c) => {
    if (SAMPLE_BUDGETS[c.id] && !c.budget) {
      sampleBudgetIds.push(c.id);
      const rollover = c.id === 'cat-entertainment' || c.id === 'cat-health';
      return { ...c, budget: SAMPLE_BUDGETS[c.id], rollover, rolloverStart: rollover ? shiftMonth(endMk, -3) : null };
    }
    return c;
  });

  return {
    transactions: tx.sort((a, b) => b.date.localeCompare(a.date)),
    accounts,
    recurring,
    goals,
    netWorth,
    rules,
    categories,
    sampleBudgetIds,
    registeredRoom: { [year]: { TFSA: 7000, RRSP: 14200, FHSA: 8000 } },
    netWorthGoal: { target: 150000, targetDate: `${Number(year) + 3}-12-31`, annualReturn: 5, startValue: netWorth[0] ? snapshotTotals(netWorth[0]).net : null, startDate: netWorth[0]?.date || null, sample: true },
  };
}
