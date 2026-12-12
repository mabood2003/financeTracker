import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DATA_VERSION, LEGACY_ACCOUNT_IDS, defaultAccounts, defaultCategories, defaultSettings, emptyData } from './defaults.js';
import { todayISO } from './dates.js';
import { nextOccurrence, uid } from './finance.js';
import { round2 } from './format.js';
import { SAMPLE_BUDGETS, buildSampleData } from './sample.js';

const STORAGE_KEY = 'ledger.v1';
/** One-time copy of your data from before a format upgrade. Never overwritten once written. */
export const BACKUP_KEY = 'ledger.v1.backup';
const StoreContext = createContext(null);

/** Fill any missing fields so older or hand-edited backups still load. */
export function normalizeData(raw) {
  const base = emptyData();
  if (!raw || typeof raw !== 'object') return base;
  const arr = (v) => (Array.isArray(v) ? v : []);
  const categories = arr(raw.categories).length ? arr(raw.categories) : defaultCategories();

  // Accounts: older data stored plain names ("Chequing") on transactions. Map those to account ids,
  // creating an account for any unknown name so nothing is lost.
  const accounts = (arr(raw.accounts).length ? arr(raw.accounts) : defaultAccounts()).map((a) => ({
    institution: '', balanceDate: null, balanceSetAt: 0, trackTransactions: true, limit: null, registered: '', loanKind: '', archived: false, holdingsDate: null,
    ...a, id: a.id || uid('acc'), balance: Number(a.balance) || 0,
    holdings: arr(a.holdings).map((h) => ({ symbol: '', name: '', assetClass: 'other', units: null, price: null, bookCost: null, ...h, id: h.id || uid('h'), value: Number(h.value) || 0 })),
  }));
  const ids = new Set(accounts.map((a) => a.id));
  const resolve = (ref) => {
    if (!ref) return ref;
    if (ids.has(ref)) return ref;
    const legacy = LEGACY_ACCOUNT_IDS[ref];
    if (legacy && ids.has(legacy)) return legacy;
    const byName = accounts.find((a) => a.name === ref);
    if (byName) return byName.id;
    const created = { ...defaultAccounts()[0], id: uid('acc'), name: String(ref), type: /credit/i.test(ref) ? 'credit' : 'chequing', placeholder: false };
    accounts.push(created);
    ids.add(created.id);
    return created.id;
  };
  const fallback = accounts.find((a) => !a.archived)?.id || accounts[0].id;

  const goal = raw.netWorthGoal && Number(raw.netWorthGoal.target) > 0 && raw.netWorthGoal.targetDate ? raw.netWorthGoal : null;

  return {
    version: DATA_VERSION,
    settings: { ...defaultSettings(), ...(raw.settings || {}) },
    categories: categories.map((c) => ({ rollover: false, rolloverStart: null, ...c, budget: Number(c.budget) || 0 })),
    transactions: arr(raw.transactions)
      .filter((t) => t && t.date && t.type)
      .map((t) => ({
        tags: [], notes: '', ...t,
        id: t.id || uid('tx'),
        amount: Number(t.amount) || 0,
        account: resolve(t.account) || fallback,
        toAccount: t.type === 'transfer' ? resolve(t.toAccount) || null : null,
      })),
    accounts,
    recurring: arr(raw.recurring).map((b) => ({ id: b.id || uid('bill'), ...b, account: resolve(b.account) || fallback })),
    goals: arr(raw.goals).map((g) => ({ contributions: [], ...g, id: g.id || uid('goal') })),
    netWorth: arr(raw.netWorth).map((s) => ({ assets: {}, liabilities: {}, ...s, id: s.id || uid('nw') })),
    netWorthGoal: goal ? { annualReturn: 5, ...goal, target: Number(goal.target) } : null,
    rules: arr(raw.rules).map((r) => ({ id: r.id || uid('rule'), ...r })),
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    const parsed = JSON.parse(raw);
    // Before upgrading older data, keep an untouched copy (restorable from Settings).
    if ((Number(parsed?.version) || 1) < DATA_VERSION && !localStorage.getItem(BACKUP_KEY)) {
      try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), fromVersion: Number(parsed?.version) || 1, raw })); } catch { /* storage full: skip */ }
    }
    return normalizeData(parsed);
  } catch {
    return emptyData();
  }
}

export function StoreProvider({ children, onSaveError }) {
  const [data, setData] = useState(load);
  const saveTimer = useRef(null);
  const skipNextSave = useRef(false);

  // Debounced persistence on every change.
  useEffect(() => {
    if (skipNextSave.current) { skipNextSave.current = false; return; }
    clearTimeout(saveTimer.current);
    pending.current = true;
    saveTimer.current = setTimeout(() => {
      pending.current = false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) {
        onSaveError?.(e);
      }
    }, 250);
    return () => clearTimeout(saveTimer.current);
  }, [data, onSaveError]);

  // Flush a pending (debounced) write when the tab closes. Only when one is pending,
  // so a stale tab never overwrites newer data saved elsewhere.
  const pending = useRef(false);
  useEffect(() => {
    const flush = () => {
      if (!pending.current) return;
      pending.current = false;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(dataRef.current)); } catch { /* ignore */ }
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);
  const dataRef = useRef(data);
  dataRef.current = data;

  // Keep multiple open tabs in sync.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        skipNextSave.current = true;
        setData(normalizeData(JSON.parse(e.newValue)));
      } catch { /* ignore */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = useCallback((fn) => setData((d) => ({ ...d, ...fn(d) })), []);

  const actions = useMemo(() => {
    const cleanTx = (t) => ({
      ...t,
      amount: round2(t.amount),
      categoryId: t.type === 'transfer' ? null : t.categoryId || null,
      toAccount: t.type === 'transfer' ? t.toAccount || null : null,
      registered: t.type === 'transfer' ? t.registered || '' : '',
      tags: Array.isArray(t.tags) ? t.tags : String(t.tags || '').split(',').map((s) => s.trim()).filter(Boolean),
    });
    return {
      // Settings
      setSettings: (patch) => update((d) => ({ settings: { ...d.settings, ...patch } })),

      // Transactions
      addTransactions: (list) => {
        const added = list.map((t) => cleanTx({ ...t, id: uid('tx'), createdAt: Date.now() }));
        update((d) => ({ transactions: [...added, ...d.transactions] }));
        return added;
      },
      updateTransaction: (id, patch) =>
        update((d) => ({ transactions: d.transactions.map((t) => (t.id === id ? cleanTx({ ...t, ...patch }) : t)) })),
      updateTransactions: (ids, patch) => {
        const set = new Set(ids);
        update((d) => ({ transactions: d.transactions.map((t) => (set.has(t.id) ? cleanTx({ ...t, ...patch }) : t)) }));
      },
      deleteTransactions: (ids) => {
        const set = new Set(ids);
        let removed = [];
        update((d) => {
          removed = d.transactions.filter((t) => set.has(t.id));
          return { transactions: d.transactions.filter((t) => !set.has(t.id)) };
        });
        return () => update((d) => ({ transactions: [...removed, ...d.transactions] }));
      },

      // Categories
      saveCategory: (cat) =>
        update((d) => {
          const exists = d.categories.some((c) => c.id === cat.id);
          const next = { budget: 0, rollover: false, rolloverStart: null, ...cat, id: cat.id || uid('cat') };
          return { categories: exists ? d.categories.map((c) => (c.id === cat.id ? next : c)) : [...d.categories, next] };
        }),
      deleteCategory: (id, reassignTo) =>
        update((d) => ({
          categories: d.categories.filter((c) => c.id !== id),
          transactions: d.transactions.map((t) => (t.categoryId === id ? { ...t, categoryId: reassignTo || null } : t)),
          recurring: d.recurring.map((b) => (b.categoryId === id ? { ...b, categoryId: reassignTo || null } : b)),
          rules: d.rules.filter((r) => r.categoryId !== id || reassignTo).map((r) => (r.categoryId === id ? { ...r, categoryId: reassignTo } : r)),
        })),

      // Rules
      saveRule: (rule) =>
        update((d) => {
          const pattern = rule.pattern.trim();
          const existing = d.rules.find((r) => r.id === rule.id || r.pattern.toUpperCase() === pattern.toUpperCase());
          if (existing) return { rules: d.rules.map((r) => (r.id === existing.id ? { ...r, ...rule, id: existing.id, pattern } : r)) };
          return { rules: [...d.rules, { ...rule, pattern, id: uid('rule') }] };
        }),
      deleteRule: (id) => update((d) => ({ rules: d.rules.filter((r) => r.id !== id) })),
      applyRulesToExisting: (onlyUncategorized = true) => {
        update((d) => {
          const rules = [...d.rules].sort((a, b) => b.pattern.length - a.pattern.length);
          const transactions = d.transactions.map((t) => {
            if (t.type === 'transfer' || (onlyUncategorized && t.categoryId)) return t;
            const desc = String(t.description || '').toUpperCase();
            const r = rules.find((x) => desc.includes(x.pattern.toUpperCase()));
            const cat = r && d.categories.find((c) => c.id === r.categoryId && c.type === t.type);
            if (!cat || cat.id === t.categoryId) return t;
            return { ...t, categoryId: cat.id };
          });
          return { transactions };
        });
      },

      // Recurring bills
      saveBill: (bill) =>
        update((d) => {
          const anchorDay = Number(bill.nextDue?.slice(8, 10)) || 1;
          const next = { paused: false, autoPay: false, ...bill, amount: round2(bill.amount), anchorDay, id: bill.id || uid('bill') };
          const exists = d.recurring.some((b) => b.id === next.id);
          return { recurring: exists ? d.recurring.map((b) => (b.id === next.id ? next : b)) : [...d.recurring, next] };
        }),
      deleteBill: (id) => update((d) => ({ recurring: d.recurring.filter((b) => b.id !== id) })),
      /** Log a bill occurrence as an expense and advance its next due date. Returns an undo fn. */
      logBillPaid: (billId, { date } = {}) => {
        let snapshot = null;
        const txId = uid('tx');
        update((d) => {
          const bill = d.recurring.find((b) => b.id === billId);
          if (!bill) return {};
          snapshot = bill;
          const tx = cleanTx({
            id: txId,
            date: date || todayISO(),
            type: 'expense',
            amount: bill.amount,
            categoryId: bill.categoryId,
            description: bill.name,
            account: bill.account || d.accounts[0]?.id,
            tags: ['recurring'],
            notes: `Bill due ${bill.nextDue}`,
            recurringId: bill.id,
            sample: bill.sample || undefined,
            createdAt: Date.now(),
          });
          const nextDue = nextOccurrence(bill.nextDue, bill.frequency, bill.anchorDay);
          return {
            transactions: [tx, ...d.transactions],
            recurring: d.recurring.map((b) => (b.id === billId ? { ...b, nextDue, lastPaid: tx.date } : b)),
          };
        });
        return () =>
          update((d) => ({
            transactions: d.transactions.filter((t) => t.id !== txId),
            recurring: snapshot ? d.recurring.map((b) => (b.id === billId ? snapshot : b)) : d.recurring,
          }));
      },

      // Accounts
      saveAccount: (acc) =>
        update((d) => {
          const existing = d.accounts.find((a) => a.id === acc.id);
          const balanceChanged = !existing || Number(existing.balance) !== Number(acc.balance) || existing.balanceDate !== acc.balanceDate;
          const next = {
            ...defaultAccounts()[0],
            ...existing,
            ...acc,
            id: acc.id || uid('acc'),
            balance: round2(acc.balance),
            limit: acc.limit === '' || acc.limit == null ? null : round2(acc.limit),
            placeholder: false,
            balanceSetAt: balanceChanged ? Date.now() : existing?.balanceSetAt || 0,
          };
          return { accounts: existing ? d.accounts.map((a) => (a.id === next.id ? next : a)) : [...d.accounts, next] };
        }),
      /** Set an account's balance as of a date (reconcile). Later transactions adjust from here. */
      setAccountBalance: (id, balance, date = todayISO()) =>
        update((d) => ({
          accounts: d.accounts.map((a) => (a.id === id ? { ...a, balance: round2(balance), balanceDate: date, balanceSetAt: Date.now(), placeholder: false } : a)),
        })),
      /** Replace an investment account's holdings. The balance becomes holdings + cash as of today. */
      saveHoldings: (id, holdings, cash = 0) =>
        update((d) => {
          const list = holdings.map((h) => {
            const units = h.units === '' || h.units == null ? null : Number(h.units);
            const price = h.price === '' || h.price == null ? null : Number(h.price);
            const value = units != null && price != null ? round2(units * price) : round2(Number(h.value) || 0);
            return {
              id: h.id || uid('h'), symbol: String(h.symbol || '').trim().toUpperCase(), name: String(h.name || '').trim(), assetClass: h.assetClass || 'other',
              units, price, value, bookCost: h.bookCost === '' || h.bookCost == null ? null : round2(h.bookCost),
            };
          });
          const total = round2(list.reduce((s, h) => s + h.value, 0) + (Number(cash) || 0));
          return {
            accounts: d.accounts.map((a) => (a.id === id
              ? { ...a, holdings: list, holdingsDate: todayISO(), balance: total, balanceDate: todayISO(), balanceSetAt: Date.now(), placeholder: false }
              : a)),
          };
        }),
      deleteAccount: (id, reassignTo) =>
        update((d) => {
          if (d.accounts.length <= 1) return {};
          const target = reassignTo || d.accounts.find((a) => a.id !== id)?.id;
          return {
            accounts: d.accounts.filter((a) => a.id !== id),
            transactions: d.transactions
              .map((t) => ({ ...t, account: t.account === id ? target : t.account, toAccount: t.toAccount === id ? target : t.toAccount }))
              // A transfer that now goes from an account to itself is meaningless; drop it.
              .filter((t) => !(t.type === 'transfer' && t.account === t.toAccount)),
            recurring: d.recurring.map((b) => (b.account === id ? { ...b, account: target } : b)),
          };
        }),

      // Goals
      saveGoal: (goal) =>
        update((d) => {
          const next = { contributions: [], ...goal, target: round2(goal.target), saved: round2(goal.saved), id: goal.id || uid('goal') };
          const exists = d.goals.some((g) => g.id === next.id);
          return { goals: exists ? d.goals.map((g) => (g.id === next.id ? next : g)) : [...d.goals, next] };
        }),
      deleteGoal: (id) => update((d) => ({ goals: d.goals.filter((g) => g.id !== id) })),
      contributeToGoal: (id, amount, { date = todayISO(), recordTransfer = false, fromAccount, toAccount } = {}) =>
        update((d) => {
          const goal = d.goals.find((g) => g.id === id);
          if (!goal) return {};
          const amt = round2(amount);
          const goals = d.goals.map((g) =>
            g.id === id ? { ...g, saved: round2((g.saved || 0) + amt), contributions: [...(g.contributions || []), { date, amount: amt }] } : g
          );
          if (!recordTransfer || amt <= 0) return { goals };
          const tx = cleanTx({
            id: uid('tx'), date, type: 'transfer', amount: amt, account: fromAccount, toAccount,
            description: `Transfer to ${goal.name}`, tags: ['goal'], notes: '', createdAt: Date.now(),
          });
          return { goals, transactions: [tx, ...d.transactions] };
        }),

      // Net worth
      saveSnapshot: (snap) =>
        update((d) => {
          // A new snapshot on a date that already has one replaces it (one snapshot per day).
          const sameDay = !snap.id && d.netWorth.find((s) => s.date === snap.date);
          const next = { ...snap, id: snap.id || sameDay?.id || uid('nw') };
          const exists = d.netWorth.some((s) => s.id === next.id);
          return { netWorth: exists ? d.netWorth.map((s) => (s.id === next.id ? next : s)) : [...d.netWorth, next] };
        }),
      setNetWorthGoal: (goal) => update(() => ({ netWorthGoal: goal ? { annualReturn: 5, ...goal, target: round2(goal.target) } : null })),
      deleteSnapshot: (id) => update((d) => ({ netWorth: d.netWorth.filter((s) => s.id !== id) })),

      // Registered room
      setRegisteredRoom: (year, type, room) =>
        update((d) => ({
          settings: {
            ...d.settings,
            registeredRoom: { ...d.settings.registeredRoom, [year]: { ...(d.settings.registeredRoom[year] || {}), [type]: Number(room) || 0 } },
          },
        })),

      // Data management
      replaceAll: (raw) => setData(normalizeData(raw)),
      mergeData: (raw) =>
        update((d) => {
          const inc = normalizeData(raw);
          const mergeById = (a, b) => {
            const ids = new Set(a.map((x) => x.id));
            return [...a, ...b.filter((x) => !ids.has(x.id))];
          };
          return {
            categories: mergeById(d.categories, inc.categories),
            accounts: mergeById(d.accounts, inc.accounts),
            transactions: mergeById(d.transactions, inc.transactions),
            recurring: mergeById(d.recurring, inc.recurring),
            goals: mergeById(d.goals, inc.goals),
            netWorth: mergeById(d.netWorth, inc.netWorth),
            rules: mergeById(d.rules, inc.rules),
            netWorthGoal: d.netWorthGoal || inc.netWorthGoal,
          };
        }),
      clearAll: () => setData((d) => ({ ...emptyData(), settings: { ...defaultSettings(), currency: d.settings.currency, theme: d.settings.theme } })),
      setSampleData: (on) =>
        update((d) => {
          if (on) {
            const s = buildSampleData(d);
            // Drop untouched starter accounts so the demo isn't cluttered with empty ones.
            const used = new Set(d.transactions.flatMap((t) => [t.account, t.toAccount]).concat(d.recurring.map((b) => b.account)));
            const keptAccounts = d.accounts.filter((a) => !(a.placeholder && !a.balance && !used.has(a.id)));
            return {
              accounts: [...keptAccounts, ...s.accounts],
              transactions: [...d.transactions, ...s.transactions],
              recurring: [...d.recurring, ...s.recurring],
              goals: [...d.goals, ...s.goals],
              netWorth: [...d.netWorth, ...s.netWorth],
              rules: [...d.rules, ...s.rules],
              netWorthGoal: d.netWorthGoal || s.netWorthGoal,
              categories: s.categories,
              settings: { ...d.settings, sampleLoaded: true, sampleBudgetIds: s.sampleBudgetIds, registeredRoom: { ...s.registeredRoom, ...d.settings.registeredRoom } },
            };
          }
          const keep = (x) => !x.sample;
          const budgetIds = new Set(d.settings.sampleBudgetIds || []);
          const accountsLeft = d.accounts.filter(keep);
          const finalAccounts = accountsLeft.length ? accountsLeft : defaultAccounts();
          // Your own entries that pointed at a demo account move to your first account.
          const alive = new Set(finalAccounts.map((a) => a.id));
          const home = finalAccounts[0].id;
          const fix = (ref) => (ref && !alive.has(ref) ? home : ref);
          return {
            accounts: finalAccounts,
            transactions: d.transactions.filter(keep).map((t) => ({ ...t, account: fix(t.account), toAccount: fix(t.toAccount) })).filter((t) => !(t.type === 'transfer' && t.account === t.toAccount)),
            recurring: d.recurring.filter(keep).map((b) => ({ ...b, account: fix(b.account) })),
            goals: d.goals.filter(keep),
            netWorth: d.netWorth.filter(keep),
            rules: d.rules.filter(keep),
            netWorthGoal: d.netWorthGoal?.sample ? null : d.netWorthGoal,
            // Reset sample budgets only if the user hasn't changed them.
            categories: d.categories.map((c) => (budgetIds.has(c.id) && c.budget === SAMPLE_BUDGETS[c.id] ? { ...c, budget: 0, rollover: false, rolloverStart: null } : c)),
            settings: { ...d.settings, sampleLoaded: false, sampleBudgetIds: [] },
          };
        }),
    };
  }, [update]);

  const value = useMemo(() => ({ data, actions }), [data, actions]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/** The pre-upgrade backup, if one was made: { savedAt, fromVersion, raw }. */
export function readBackup() {
  try { return JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null'); } catch { return null; }
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
