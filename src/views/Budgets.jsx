import { useMemo, useState } from 'react';
import { Pencil, PiggyBank, Plus, Repeat, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { PALETTE } from '../lib/defaults.js';
import { currentMonth, formatMonth, shiftMonth } from '../lib/dates.js';
import { budgetRows, monthTotals, spendMatrix } from '../lib/finance.js';
import { round2 } from '../lib/format.js';
import { Badge, Button, Card, CardHeader, ColorDot, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressBar, STATUS, Segmented, Select, cx, useToast } from '../components/ui.jsx';
import { MonthPicker } from '../components/charts.jsx';

function BudgetInput({ value, onCommit }) {
  const [v, setV] = useState(value ? String(value) : '');
  const [focused, setFocused] = useState(false);
  const display = focused ? v : value ? String(value) : '';
  const commit = () => {
    setFocused(false);
    const n = round2(parseFloat(String(v).replace(/[$,]/g, '')) || 0);
    if (n !== value) onCommit(Math.max(0, n));
  };
  return (
    <input
      inputMode="decimal"
      placeholder="Set budget"
      value={display}
      onFocus={() => { setFocused(true); setV(value ? String(value) : ''); }}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(String(value || '')); e.currentTarget.blur(); } }}
      className="h-8 w-28 rounded-md border border-transparent bg-slate-50 px-2 text-right text-sm tabular-nums hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:bg-slate-800/60 dark:hover:border-slate-600 dark:focus:bg-slate-950"
      aria-label="Monthly budget"
    />
  );
}

function CategoryModal({ open, onClose, category }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const isNew = !category?.id;
  const [f, setF] = useState(() => category || { name: '', type: 'expense', color: PALETTE[0].light, budget: 0 });
  const [error, setError] = useState('');
  const save = () => {
    const name = f.name.trim();
    if (!name) return setError('Name is required');
    if (data.categories.some((c) => c.id !== f.id && c.name.toLowerCase() === name.toLowerCase() && c.type === f.type)) return setError('A category with this name already exists');
    actions.saveCategory({ ...f, name, budget: round2(Math.max(0, parseFloat(f.budget) || 0)) });
    toast(isNew ? `Added ${name}` : `Saved ${name}`);
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={isNew ? 'New category' : `Edit ${category.name}`} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4" onKeyDown={(e) => e.key === 'Enter' && save()}>
        <Field label="Name" error={error}><Input value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setError(''); }} placeholder="e.g. Pets" /></Field>
        <Field label="Type">
          <Segmented value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
        </Field>
        <Field label="Color">
          <div className="flex flex-wrap items-center gap-2">
            {PALETTE.map((p) => (
              <button key={p.light} type="button" onClick={() => setF({ ...f, color: p.light })} title={p.name} aria-label={p.name}
                className={cx('h-7 w-7 rounded-full ring-offset-2 transition-transform hover:scale-110 dark:ring-offset-slate-900', f.color?.toLowerCase() === p.light && 'ring-2 ring-slate-900 dark:ring-white')}
                style={{ background: p.light }} />
            ))}
            <label className="relative flex h-7 items-center gap-1.5 rounded-full border border-slate-300 pr-2.5 pl-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300" title="Custom color">
              <input type="color" value={f.color || '#64748b'} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-5 w-5 cursor-pointer rounded-full bg-transparent" />
              Custom
            </label>
          </div>
        </Field>
        {f.type === 'expense' && (
          <Field label="Monthly budget" hint="Leave at 0 for no budget">
            <Input inputMode="decimal" value={f.budget || ''} onChange={(e) => setF({ ...f, budget: e.target.value })} placeholder="0.00" className="tnum" />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function DeleteCategoryDialog({ category, onClose }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const used = category ? data.transactions.filter((t) => t.categoryId === category.id).length : 0;
  const options = category ? data.categories.filter((c) => c.id !== category.id && c.type === category.type) : [];
  const [target, setTarget] = useState('');
  return (
    <ConfirmDialog open={!!category} onClose={onClose} title={`Delete ${category?.name}?`} confirmLabel="Delete category"
      onConfirm={() => { actions.deleteCategory(category.id, target || null); toast(`Deleted ${category.name}`); }}>
      {used > 0 ? (
        <>
          <p>{used} transaction{used > 1 ? 's use' : ' uses'} this category. Move them to:</p>
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Uncategorized</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </>
      ) : <p>No transactions use this category.</p>}
    </ConfirmDialog>
  );
}

function RulesCard() {
  const { data, actions } = useStore();
  const { catName, catColor } = useApp();
  const toast = useToast();
  const [pattern, setPattern] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [editId, setEditId] = useState(null);

  const sortedRules = [...data.rules].sort((a, b) => a.pattern.localeCompare(b.pattern));
  const matchCount = (p) => data.transactions.filter((t) => t.description.toUpperCase().includes(p.toUpperCase())).length;
  const uncategorizedFixable = useMemo(() => {
    const rules = [...data.rules].sort((a, b) => b.pattern.length - a.pattern.length);
    return data.transactions.filter((t) => {
      if (t.type === 'transfer' || t.categoryId) return false;
      const r = rules.find((x) => t.description.toUpperCase().includes(x.pattern.toUpperCase()));
      return r && data.categories.some((c) => c.id === r.categoryId && c.type === t.type);
    }).length;
  }, [data.rules, data.transactions, data.categories]);

  const submit = (e) => {
    e.preventDefault();
    if (!pattern.trim() || !categoryId) return;
    actions.saveRule({ id: editId || undefined, pattern: pattern.trim().toUpperCase(), categoryId });
    toast(editId ? 'Rule updated' : `Rule added — matches ${matchCount(pattern.trim())} existing transactions`);
    setPattern(''); setCategoryId(''); setEditId(null);
  };

  return (
    <Card>
      <CardHeader
        title="Auto-categorization rules"
        subtitle="When a description contains the keyword, quick-add and CSV import pick the category automatically. Longest match wins."
        actions={uncategorizedFixable > 0 && (
          <Button size="sm" icon={Wand2} onClick={() => { actions.applyRulesToExisting(true); toast(`Categorized ${uncategorizedFixable} transactions`); }}>
            Apply to {uncategorizedFixable} uncategorized
          </Button>
        )}
      />
      <form onSubmit={submit} className="flex flex-wrap gap-2 px-5 pb-4">
        <Input className="min-w-[160px] flex-1 uppercase" placeholder="Keyword, e.g. COSTCO" value={pattern} onChange={(e) => setPattern(e.target.value)} aria-label="Keyword" />
        <Select className="w-auto min-w-[160px]" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
          <option value="">Category…</option>
          {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.type})</option>)}
        </Select>
        <Button type="submit" variant="primary" icon={editId ? Pencil : Plus} disabled={!pattern.trim() || !categoryId}>{editId ? 'Update' : 'Add rule'}</Button>
        {editId && <Button variant="ghost" onClick={() => { setEditId(null); setPattern(''); setCategoryId(''); }}>Cancel</Button>}
      </form>
      {!sortedRules.length ? (
        <EmptyState icon={Sparkles} title="No rules yet">Tick “Always categorize…” when adding a transaction, or add a keyword above. Even without rules, past transactions from the same merchant are used as hints.</EmptyState>
      ) : (
        <ul className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
          {sortedRules.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-5 py-2 text-sm">
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">{r.pattern}</code>
              <span className="text-slate-400">→</span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-slate-700 dark:text-slate-300"><ColorDot color={catColor(r.categoryId)} size={8} />{catName(r.categoryId)}</span>
              <span className="hidden text-xs text-slate-500 tabular-nums sm:inline">{matchCount(r.pattern)} matches</span>
              <IconButton icon={Pencil} label="Edit rule" size={14} onClick={() => { setEditId(r.id); setPattern(r.pattern); setCategoryId(r.categoryId); }} />
              <IconButton icon={Trash2} label="Delete rule" size={14} tone="danger" onClick={() => { actions.deleteRule(r.id); toast('Rule deleted'); }} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Budgets({ params }) {
  const { data, actions } = useStore();
  const { catColor, fmt, fmt0 } = useApp();
  const toast = useToast();
  const [month, setMonth] = useState(params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : currentMonth());
  const [editing, setEditing] = useState(null); // category | {} for new
  const [deleting, setDeleting] = useState(null);
  const [sortBy, setSortBy] = useState('pct');

  const matrix = useMemo(() => spendMatrix(data.transactions), [data.transactions]);
  const rows = useMemo(() => {
    const r = budgetRows(data.categories, month, matrix);
    const key = { pct: (x) => (x.total > 0 ? x.pct : -1), spent: (x) => x.spent, name: (x) => x.category.name };
    return r.sort((a, b) => (sortBy === 'name' ? a.category.name.localeCompare(b.category.name) : key[sortBy](b) - key[sortBy](a)));
  }, [data.categories, month, matrix, sortBy]);

  const budgeted = rows.filter((r) => r.total > 0);
  const sum = budgeted.reduce((a, r) => ({ total: a.total + r.total, spent: a.spent + r.spent }), { total: 0, spent: 0 });
  const unbudgetedSpend = rows.filter((r) => r.total === 0).reduce((s, r) => s + r.spent, 0);
  const income = monthTotals(data.transactions, month).income;
  const overCount = budgeted.filter((r) => r.pct >= 100).length;
  const plannedIncome = monthTotals(data.transactions, shiftMonth(month, -1)).income;

  const toggleRollover = (c) => {
    const on = !c.rollover;
    actions.saveCategory({ ...c, rollover: on, rolloverStart: on ? c.rolloverStart && c.rolloverStart < month ? c.rolloverStart : month : null });
    toast(on ? `${c.name}: unused budget from ${formatMonth(month, 'short')} onward rolls into the next month` : `${c.name}: rollover off`);
  };

  return (
    <>
      <PageHeader
        title="Budgets & Categories"
        subtitle="Set a monthly amount per category. Click any amount to edit it."
        actions={<><MonthPicker value={month} onChange={setMonth} /><Button variant="primary" icon={Plus} onClick={() => setEditing({})}>New category</Button></>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total budgeted', value: fmt0(sum.total), sub: `${budgeted.length} categories${income ? ` · ${((sum.total / income) * 100).toFixed(0)}% of income` : ''}` },
          { label: 'Spent (budgeted)', value: fmt0(sum.spent), sub: sum.total ? `${((sum.spent / sum.total) * 100).toFixed(0)}% used` : '—' },
          { label: sum.total - sum.spent >= 0 ? 'Remaining' : 'Over budget', value: fmt0(Math.abs(sum.total - sum.spent)), sub: unbudgetedSpend ? `+ ${fmt0(unbudgetedSpend)} spent in unbudgeted categories` : 'All spending is budgeted', tone: sum.total - sum.spent < 0 ? 'text-red-600 dark:text-red-400' : '' },
          { label: 'Categories over', value: String(overCount), sub: overCount ? 'Review the red bars below' : 'Nothing over budget', tone: overCount ? 'text-red-600 dark:text-red-400' : '' },
        ].map((k) => (
          <Card key={k.label} className="p-5">
            <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className={cx('mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white', k.tone)}>{k.value}</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{k.sub}</div>
          </Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardHeader
          title={`Budget vs. actual — ${formatMonth(month)}`}
          subtitle={<span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            {['ok', 'warn', 'over'].map((s) => { const S = STATUS[s]; const I = S.icon; return <span key={s} className="inline-flex items-center gap-1"><I size={12} className={S.text} /> {s === 'ok' ? 'Under 75%' : s === 'warn' ? '75–99%' : '100%+'}</span>; })}
            <span className="inline-flex items-center gap-1"><Repeat size={12} /> Rollover on</span>
          </span>}
          actions={<Segmented size="sm" value={sortBy} onChange={setSortBy} options={[{ value: 'pct', label: '% used' }, { value: 'spent', label: 'Spent' }, { value: 'name', label: 'A–Z' }]} />}
        />
        {plannedIncome > 0 && sum.total === 0 && (
          <div className="mx-5 mb-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
            Tip: last month's income was {fmt0(plannedIncome)}. Click “Set budget” next to a category to start.
          </div>
        )}
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r) => {
            const st = STATUS[r.status];
            const Icon = st.icon;
            return (
              <div key={r.category.id} className="grid grid-cols-1 items-center gap-x-5 gap-y-2 px-5 py-3.5 md:grid-cols-[minmax(160px,1.1fr)_2fr_auto]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ColorDot color={catColor(r.category.id)} />
                  <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{r.category.name}</span>
                  <button
                    type="button"
                    onClick={() => toggleRollover(r.category)}
                    title={r.category.rollover ? 'Rollover is on — click to turn off' : 'Turn on rollover: unused budget carries into next month'}
                    aria-pressed={r.category.rollover}
                    className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors', r.category.rollover ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800')}
                  >
                    <Repeat size={11} /> {r.category.rollover ? 'Rollover' : ''}
                  </button>
                </div>
                <div className="min-w-0">
                  <ProgressBar pct={r.pct} status={r.status === 'none' ? 'bg-slate-300 dark:bg-slate-600' : r.status} />
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span className={cx('inline-flex items-center gap-1 font-medium', st.text)}>
                      <Icon size={12} />{r.total > 0 ? `${isFinite(r.pct) ? r.pct.toFixed(0) : '∞'}% · ${st.label}` : r.spent > 0 ? 'No budget set' : 'No budget'}
                    </span>
                    <span>
                      <span className="text-slate-800 dark:text-slate-200">{fmt(r.spent)}</span> spent
                      {r.total > 0 && <> · <span className={r.remaining < 0 ? 'font-medium text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-slate-200'}>{fmt(Math.abs(r.remaining))}</span> {r.remaining < 0 ? 'over' : 'left'}</>}
                      {r.carry > 0 && <> · <span className="text-blue-600 dark:text-blue-400">+{fmt(r.carry)} rolled over</span></>}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1">
                  <BudgetInput key={r.category.id + r.category.budget} value={r.category.budget} onCommit={(n) => { actions.saveCategory({ ...r.category, budget: n }); toast(`${r.category.name} budget set to ${fmt(n)}/month`); }} />
                  <IconButton icon={Pencil} label={`Edit ${r.category.name}`} size={14} onClick={() => setEditing(r.category)} />
                  <IconButton icon={Trash2} label={`Delete ${r.category.name}`} size={14} tone="danger" onClick={() => setDeleting(r.category)} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Income categories" subtitle="Used to classify money coming in." actions={<Button size="sm" icon={Plus} onClick={() => setEditing({ name: '', type: 'income', color: PALETTE[5].light, budget: 0 })}>Add</Button>} />
          <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
            {data.categories.filter((c) => c.type === 'income').map((c) => {
              const total = monthTotals(data.transactions.filter((t) => t.categoryId === c.id), month).income;
              return (
                <li key={c.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <ColorDot color={catColor(c.id)} />
                  <span className="flex-1 font-medium text-slate-800 dark:text-slate-200">{c.name}</span>
                  <span className="text-slate-500 tabular-nums">{fmt(total)} in {formatMonth(month, 'monthOnly')}</span>
                  <IconButton icon={Pencil} label={`Edit ${c.name}`} size={14} onClick={() => setEditing(c)} />
                  <IconButton icon={Trash2} label={`Delete ${c.name}`} size={14} tone="danger" onClick={() => setDeleting(c)} />
                </li>
              );
            })}
          </ul>
          {!data.categories.some((c) => c.type === 'income') && <EmptyState icon={PiggyBank} title="No income categories" />}
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Badge tone="blue" className="mr-1"><Repeat size={10} /> Rollover</Badge>
            When on, any unspent budget is added to the next month's budget (starting from the month you turn it on). Overspending doesn't carry forward as a deficit.
          </div>
        </Card>
        <RulesCard />
      </div>

      {editing && <CategoryModal open onClose={() => setEditing(null)} category={editing.id ? editing : editing.type ? editing : undefined} />}
      <DeleteCategoryDialog key={deleting?.id} category={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
