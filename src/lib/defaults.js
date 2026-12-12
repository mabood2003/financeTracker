// Validated categorical palette (dataviz reference instance). Order matters:
// adjacent slots are CVD-separated. Dark-mode steps are looked up by light hex.
export const PALETTE = [
  { light: '#2a78d6', dark: '#3987e5', name: 'Blue' },
  { light: '#eb6834', dark: '#d95926', name: 'Orange' },
  { light: '#1baf7a', dark: '#199e70', name: 'Aqua' },
  { light: '#eda100', dark: '#c98500', name: 'Yellow' },
  { light: '#e87ba4', dark: '#d55181', name: 'Magenta' },
  { light: '#008300', dark: '#008300', name: 'Green' },
  { light: '#6250d6', dark: '#9085e9', name: 'Violet' },
  { light: '#e34948', dark: '#e66767', name: 'Red' },
  { light: '#9c6b30', dark: '#b8864a', name: 'Brown' },
  { light: '#0e7c86', dark: '#2a9da8', name: 'Teal' },
  { light: '#64748b', dark: '#94a3b8', name: 'Slate' },
];

const DARK_LOOKUP = Object.fromEntries(PALETTE.map((p) => [p.light.toLowerCase(), p.dark]));

/** Resolve a stored (light) color to the step for the active theme. Custom colors pass through. */
export function themedColor(hex, isDark) {
  if (!hex) return isDark ? '#94a3b8' : '#64748b';
  return isDark ? DARK_LOOKUP[hex.toLowerCase()] || hex : hex;
}

export const OTHER_COLOR = { light: '#a3a29b', dark: '#6b6a64' };

/**
 * Account types. `liability` accounts store the amount owed as a positive balance.
 * `nw` says which net-worth snapshot field the balance rolls into.
 */
export const ACCOUNT_TYPES = [
  { id: 'chequing', label: 'Chequing', group: 'Cash & savings', nw: 'cash' },
  { id: 'savings', label: 'Savings / HISA', group: 'Cash & savings', nw: 'savings' },
  { id: 'cash', label: 'Cash', group: 'Cash & savings', nw: 'cash' },
  { id: 'investment', label: 'Investment', group: 'Investments', nw: 'brokerage' },
  { id: 'property', label: 'Property', group: 'Property & other', nw: 'property' },
  { id: 'asset', label: 'Other asset (car, etc.)', group: 'Property & other', nw: 'otherAssets' },
  { id: 'credit', label: 'Credit card', group: 'Credit cards', liability: true, nw: 'creditCards' },
  { id: 'loc', label: 'Line of credit', group: 'Loans & lines of credit', liability: true, nw: 'carLoan' },
  { id: 'loan', label: 'Loan / mortgage', group: 'Loans & lines of credit', liability: true, nw: 'otherLiabilities' },
];

export const ACCOUNT_GROUPS = ['Cash & savings', 'Investments', 'Credit cards', 'Loans & lines of credit', 'Property & other'];

export const LOAN_KINDS = [
  { id: 'student', label: 'Student loan', nw: 'studentLoans' },
  { id: 'mortgage', label: 'Mortgage', nw: 'mortgage' },
  { id: 'car', label: 'Car loan', nw: 'carLoan' },
  { id: 'other', label: 'Other loan', nw: 'otherLiabilities' },
];

/**
 * Investment asset classes. Colors are the first 8 validated palette slots in order
 * (CVD-checked as adjacent pairs); "Other" uses the neutral Other gray.
 */
export const ASSET_CLASSES = [
  { id: 'ca-equity', label: 'Canadian stocks', color: PALETTE[0].light },
  { id: 'us-equity', label: 'US stocks', color: PALETTE[1].light },
  { id: 'intl-equity', label: 'International stocks', color: PALETTE[2].light },
  { id: 'all-in-one', label: 'All-in-one / balanced funds', color: PALETTE[3].light },
  { id: 'bonds', label: 'Bonds & fixed income', color: PALETTE[4].light },
  { id: 'cash', label: 'Cash, GICs & money market', color: PALETTE[5].light },
  { id: 'crypto', label: 'Crypto', color: PALETTE[6].light },
  { id: 'real-estate', label: 'Real estate / REITs', color: PALETTE[7].light },
  { id: 'other', label: 'Other', color: null },
];
export const assetClass = (id) => ASSET_CLASSES.find((c) => c.id === id) || ASSET_CLASSES[ASSET_CLASSES.length - 1];

export const accountType = (id) => ACCOUNT_TYPES.find((t) => t.id === id) || ACCOUNT_TYPES[0];
export const isLiability = (acc) => !!accountType(acc?.type).liability;

/** Starter accounts for a fresh install. Ids match the old fixed account names so older data migrates cleanly. */
export function defaultAccounts() {
  const a = (id, name, type) => ({ id, name, institution: '', type, balance: 0, balanceDate: null, balanceSetAt: 0, trackTransactions: true, limit: null, registered: '', loanKind: '', archived: false, holdings: [], holdingsDate: null, placeholder: true });
  return [
    a('acc-chequing', 'Chequing', 'chequing'),
    a('acc-credit', 'Credit Card', 'credit'),
    a('acc-savings', 'Savings', 'savings'),
    a('acc-investment', 'Investment', 'investment'),
  ];
}

/** Old builds stored account *names*; map them to the starter account ids. */
export const LEGACY_ACCOUNT_IDS = { Chequing: 'acc-chequing', 'Credit Card': 'acc-credit', Savings: 'acc-savings', Investment: 'acc-investment' };

export const TX_TYPES = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
];

export const FREQUENCIES = [
  { id: 'weekly', label: 'Weekly', perMonth: 52 / 12 },
  { id: 'biweekly', label: 'Every 2 weeks', perMonth: 26 / 12 },
  { id: 'monthly', label: 'Monthly', perMonth: 1 },
  { id: 'quarterly', label: 'Quarterly', perMonth: 1 / 3 },
  { id: 'annual', label: 'Annual', perMonth: 1 / 12 },
];

export const REGISTERED_TYPES = ['TFSA', 'RRSP', 'FHSA'];

/** Annual contribution limits used to prefill room (user can override with their CRA numbers). */
export const REGISTERED_DEFAULT_ROOM = { TFSA: 7000, RRSP: 33810, FHSA: 8000 };

export function defaultCategories() {
  const c = (id, name, type, color) => ({ id, name, type, color, budget: 0, rollover: false, rolloverStart: null });
  return [
    c('cat-housing', 'Housing', 'expense', PALETTE[0].light),
    c('cat-groceries', 'Groceries', 'expense', PALETTE[1].light),
    c('cat-dining', 'Dining', 'expense', PALETTE[2].light),
    c('cat-transport', 'Transport', 'expense', PALETTE[3].light),
    c('cat-utilities', 'Utilities', 'expense', PALETTE[4].light),
    c('cat-subscriptions', 'Subscriptions', 'expense', PALETTE[5].light),
    c('cat-entertainment', 'Entertainment', 'expense', PALETTE[6].light),
    c('cat-health', 'Health', 'expense', PALETTE[7].light),
    c('cat-shopping', 'Shopping', 'expense', PALETTE[8].light),
    c('cat-other', 'Other', 'expense', PALETTE[10].light),
    c('cat-salary', 'Salary', 'income', PALETTE[5].light),
    c('cat-investments', 'Investments', 'income', PALETTE[6].light),
    c('cat-other-income', 'Other Income', 'income', PALETTE[9].light),
  ];
}

export function defaultSettings() {
  return {
    currency: 'CAD',
    theme: 'system',
    sampleLoaded: false,
    sampleBudgetIds: [],
    registeredRoom: {}, // { '2026': { TFSA: 7000, RRSP: 33810, FHSA: 8000 } }
  };
}

/** Bump when the stored shape changes; the store keeps a one-time backup of older data. */
export const DATA_VERSION = 2;

export function emptyData() {
  return {
    version: DATA_VERSION,
    settings: defaultSettings(),
    categories: defaultCategories(),
    accounts: defaultAccounts(),
    transactions: [],
    recurring: [],
    goals: [],
    netWorth: [],
    netWorthGoal: null, // { target, targetDate, annualReturn, startValue, startDate }
    rules: [],
  };
}

export const ASSET_FIELDS = [
  { key: 'cash', label: 'Cash & Chequing' },
  { key: 'savings', label: 'Savings / HISA' },
  { key: 'tfsa', label: 'TFSA' },
  { key: 'rrsp', label: 'RRSP / 401(k)' },
  { key: 'fhsa', label: 'FHSA' },
  { key: 'brokerage', label: 'Brokerage (non-registered)' },
  { key: 'property', label: 'Property' },
  { key: 'otherAssets', label: 'Other assets' },
];

export const LIABILITY_FIELDS = [
  { key: 'creditCards', label: 'Credit cards' },
  { key: 'studentLoans', label: 'Student loans' },
  { key: 'mortgage', label: 'Mortgage' },
  { key: 'carLoan', label: 'Car / line of credit' },
  { key: 'otherLiabilities', label: 'Other liabilities' },
];
