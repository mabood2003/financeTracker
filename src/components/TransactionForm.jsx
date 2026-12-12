import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { REGISTERED_TYPES } from '../lib/defaults.js';
import AccountSelect, { defaultAccountId } from './AccountSelect.jsx';
import { todayISO } from '../lib/dates.js';
import { normalizeMerchant, suggestCategory } from '../lib/finance.js';
import { Button, Field, Input, Segmented, Select, cx } from './ui.jsx';

const blank = (accounts) => {
  const account = defaultAccountId(accounts, ['credit', 'chequing']);
  return {
  date: todayISO(),
  type: 'expense',
  amount: '',
  categoryId: '',
  description: '',
  account,
  toAccount: defaultAccountId(accounts, ['savings', 'investment'], account),
  registered: '',
  tags: '',
  notes: '',
  };
};

/** Evaluate simple arithmetic like "12.50+3.25" so amounts can be split/summed while typing. */
function evalAmount(raw) {
  const s = String(raw).replace(/[$,\s]/g, '');
  if (!s) return NaN;
  if (!/^[\d.+\-*/()]+$/.test(s)) return NaN;
  try {
    // Safe: input is restricted to digits and arithmetic operators above.
    const v = Function(`"use strict";return (${s})`)();
    return typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : NaN;
  } catch {
    return NaN;
  }
}

export default function TransactionForm({ initial, onSaved, onCancel, layout = 'grid' }) {
  const { data, actions } = useStore();
  const { catName, fmt } = useApp();
  const [form, setForm] = useState(() => ({ ...blank(data.accounts), ...initial, tags: Array.isArray(initial?.tags) ? initial.tags.join(', ') : initial?.tags || '' }));
  const [catTouched, setCatTouched] = useState(!!initial?.categoryId);
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState({});
  const amountRef = useRef(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const cats = data.categories.filter((c) => c.type === form.type);

  // Unique past merchants for autocomplete.
  const merchants = useMemo(() => {
    const seen = new Map();
    for (const t of data.transactions) if (t.description && !seen.has(t.description)) seen.set(t.description, t);
    return [...seen.keys()].slice(0, 400);
  }, [data.transactions]);

  const suggestion = useMemo(
    () => (form.type === 'transfer' ? null : suggestCategory(form.description, { rules: data.rules, transactions: data.transactions, type: form.type, categories: data.categories })),
    [form.description, form.type, data.rules, data.transactions, data.categories]
  );

  // Auto-apply suggestion until the user picks a category themselves.
  useEffect(() => {
    if (!catTouched && suggestion) set('categoryId', suggestion.categoryId);
  }, [suggestion, catTouched]);

  // Keep category valid for the selected type.
  useEffect(() => {
    if (form.type === 'transfer') return;
    if (form.categoryId && !cats.some((c) => c.id === form.categoryId)) set('categoryId', '');
  }, [form.type]); // eslint-disable-line react-hooks/exhaustive-deps

  const amountValue = evalAmount(form.amount);
  const showMath = /[+\-*/]/.test(String(form.amount).replace(/^-/, '')) && isFinite(amountValue);

  const submit = (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.date) errs.date = 'Required';
    if (!isFinite(amountValue) || amountValue === 0) errs.amount = 'Enter an amount';
    if (form.type !== 'transfer' && !form.categoryId) errs.categoryId = 'Pick a category';
    if (form.type === 'transfer' && form.account === form.toAccount) errs.toAccount = 'Choose a different account';
    if (!form.description.trim()) errs.description = 'Required';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const tx = { ...form, amount: form.type === 'expense' ? amountValue : Math.abs(amountValue), description: form.description.trim() };
    const [saved] = actions.addTransactions([tx]);
    if (remember && form.type !== 'transfer') {
      const pattern = normalizeMerchant(form.description) || form.description.trim().toUpperCase();
      actions.saveRule({ pattern, categoryId: form.categoryId });
    }
    onSaved?.(saved);
    // Reset but keep date/type/account for fast consecutive entry.
    setForm((f) => ({ ...blank(data.accounts), date: f.date, type: f.type, account: f.account, toAccount: f.toAccount }));
    setCatTouched(false);
    setRemember(false);
    setErrors({});
    setTimeout(() => amountRef.current?.focus(), 0);
  };

  const ruleWouldHelp = form.type !== 'transfer' && form.description.trim().length > 2 && form.categoryId && suggestion?.source !== 'rule';

  return (
    <form onSubmit={submit} noValidate>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented
          value={form.type}
          onChange={(v) => set('type', v)}
          options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }]}
        />
        {form.type === 'transfer' && <span className="text-xs text-slate-500 dark:text-slate-400">Transfers move money between accounts and don't count as income or spending.</span>}
      </div>
      <div className={cx('grid gap-3', layout === 'grid' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2')}>
        <Field label="Date" error={errors.date}>
          <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} required />
        </Field>
        <Field label="Amount" error={errors.amount} hint={showMath ? `= ${fmt(amountValue)}` : form.type === 'expense' ? 'Negative = refund. Math like 12.5+3 works.' : undefined}>
          <Input ref={amountRef} inputMode="decimal" placeholder="0.00" value={form.amount} onChange={(e) => set('amount', e.target.value)} className="tnum" autoFocus={layout !== 'grid'} />
        </Field>
        <Field label={form.type === 'income' ? 'Payer / Description' : 'Merchant / Description'} error={errors.description} className={layout === 'grid' ? 'lg:col-span-2' : ''}>
          <Input list="merchant-list" placeholder={form.type === 'income' ? 'e.g. Payroll' : 'e.g. Loblaws'} value={form.description} onChange={(e) => set('description', e.target.value)} />
          <datalist id="merchant-list">
            {merchants.map((m) => <option key={m} value={m} />)}
          </datalist>
        </Field>
        {form.type !== 'transfer' ? (
          <Field
            label="Category"
            error={errors.categoryId}
            hint={suggestion && form.categoryId === suggestion.categoryId ? (
              <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400"><Sparkles size={11} /> Auto-filled from {suggestion.source === 'rule' ? 'a rule' : 'past transactions'}</span>
            ) : undefined}
          >
            <Select value={form.categoryId} onChange={(e) => { set('categoryId', e.target.value); setCatTouched(true); }}>
              <option value="">Select…</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        ) : (
          <Field label="Registered contribution" hint="Counts toward TFSA/RRSP/FHSA room">
            <Select value={form.registered} onChange={(e) => set('registered', e.target.value)}>
              <option value="">None</option>
              {REGISTERED_TYPES.map((r) => <option key={r} value={r}>{r}</option>)}
            </Select>
          </Field>
        )}
        <Field label={form.type === 'transfer' ? 'From account' : 'Account'}>
          <AccountSelect value={form.account} onChange={(v) => set('account', v)} />
        </Field>
        {form.type === 'transfer' && (
          <Field label={<span className="inline-flex items-center gap-1"><ArrowRight size={12} /> To account</span>} error={errors.toAccount}>
            <AccountSelect
              value={form.toAccount}
              exclude={form.account}
              onChange={(v) => {
                // Transfers into a TFSA/RRSP/FHSA account count as registered contributions automatically.
                const reg = data.accounts.find((a) => a.id === v)?.registered;
                setForm((f) => ({ ...f, toAccount: v, registered: reg || (f.registered && !reg ? '' : f.registered) }));
              }}
            />
          </Field>
        )}
        <Field label="Tags" hint="Comma-separated">
          <Input placeholder="e.g. work, reimbursable" value={form.tags} onChange={(e) => set('tags', e.target.value)} />
        </Field>
        <Field label="Notes" className={layout === 'grid' && form.type !== 'transfer' ? 'lg:col-span-1' : ''}>
          <Input placeholder="Optional" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <label className={cx('flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300', !ruleWouldHelp && 'invisible')}>
          <input type="checkbox" className="h-4 w-4 rounded accent-blue-600" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Always categorize “{normalizeMerchant(form.description) || form.description}” as {catName(form.categoryId)}
        </label>
        <div className="flex gap-2">
          {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
          <Button type="submit" variant="primary">Add {form.type}</Button>
        </div>
      </div>
    </form>
  );
}
