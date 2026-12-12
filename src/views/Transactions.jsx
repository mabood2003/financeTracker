import { Fragment, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Download, FileUp, Pencil, Receipt, Search, Tag, Trash2, X } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { REGISTERED_TYPES } from '../lib/defaults.js';
import AccountSelect from '../components/AccountSelect.jsx';
import { formatDate, formatMonth, monthRange, todayISO } from '../lib/dates.js';
import { downloadFile } from '../lib/csv.js';
import { Badge, Button, Card, ColorDot, ConfirmDialog, EmptyState, IconButton, Input, PageHeader, Select, cx, useToast } from '../components/ui.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import { transactionsToCSV } from '../components/SettingsModal.jsx';

const EMPTY_FILTERS = { q: '', type: '', category: '', account: '', month: '', from: '', to: '' };

function EditRow({ tx, onDone }) {
  const { data, actions } = useStore();
  const [f, setF] = useState({ ...tx, tags: (tx.tags || []).join(', ') });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const cats = data.categories.filter((c) => c.type === f.type);
  const cell = 'rounded-md border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-950 w-full';
  const save = () => {
    const amount = parseFloat(String(f.amount).replace(/[$,]/g, ''));
    if (!f.date || !isFinite(amount) || !f.description.trim()) return;
    let categoryId = f.categoryId;
    if (f.type !== 'transfer' && !cats.some((c) => c.id === categoryId)) categoryId = cats[0]?.id || null;
    actions.updateTransaction(tx.id, {
      ...f,
      amount: f.type === 'expense' ? amount : Math.abs(amount),
      categoryId,
      toAccount: f.type === 'transfer' ? (f.toAccount && f.toAccount !== f.account ? f.toAccount : data.accounts.find((a) => a.id !== f.account && !a.archived)?.id) : null,
      description: f.description.trim(),
    });
    onDone();
  };
  const onKey = (e) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') onDone();
  };
  return (
    <tr className="bg-blue-50/60 align-top dark:bg-blue-950/20" onKeyDown={onKey}>
      <td className="px-3 py-2" />
      <td className="px-2 py-2"><input type="date" className={cell} value={f.date} onChange={(e) => set('date', e.target.value)} aria-label="Date" /></td>
      <td className="px-2 py-2">
        <input className={cell} value={f.description} onChange={(e) => set('description', e.target.value)} aria-label="Description" autoFocus />
        <div className="mt-1 grid grid-cols-2 gap-1">
          <input className={cx(cell, 'text-xs')} placeholder="Tags" value={f.tags} onChange={(e) => set('tags', e.target.value)} aria-label="Tags" />
          <input className={cx(cell, 'text-xs')} placeholder="Notes" value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} aria-label="Notes" />
        </div>
      </td>
      <td className="px-2 py-2">
        {f.type === 'transfer' ? (
          <select className={cell} value={f.registered || ''} onChange={(e) => set('registered', e.target.value)} aria-label="Registered contribution">
            <option value="">Not registered</option>
            {REGISTERED_TYPES.map((r) => <option key={r}>{r}</option>)}
          </select>
        ) : (
          <select className={cell} value={f.categoryId || ''} onChange={(e) => set('categoryId', e.target.value)} aria-label="Category">
            <option value="">Uncategorized</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </td>
      <td className="px-2 py-2">
        <AccountSelect className="h-8 px-2 text-sm" value={f.account} onChange={(v) => set('account', v)} aria-label="Account" />
        {f.type === 'transfer' && (
          <AccountSelect className="mt-1 h-8 px-2 text-sm" value={f.toAccount || ''} exclude={f.account} onChange={(v) => set('toAccount', v)} aria-label="To account" />
        )}
      </td>
      <td className="px-2 py-2">
        <select className={cell} value={f.type} onChange={(e) => set('type', e.target.value)} aria-label="Type">
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="transfer">Transfer</option>
        </select>
      </td>
      <td className="px-2 py-2"><input className={cx(cell, 'text-right tabular-nums')} inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} aria-label="Amount" /></td>
      <td className="px-2 py-2">
        <div className="flex justify-end gap-0.5">
          <IconButton icon={Check} label="Save (Enter)" onClick={save} className="text-emerald-600 dark:text-emerald-400" />
          <IconButton icon={X} label="Cancel (Esc)" onClick={onDone} />
        </div>
      </td>
    </tr>
  );
}

export default function Transactions({ params }) {
  const { data, actions } = useStore();
  const { catColor, catName, accName, fmt, openCsvImport } = useApp();
  const toast = useToast();
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, category: params.category || '', month: params.month || '', type: params.type || '', account: params.account || '' }));
  const [sort, setSort] = useState({ key: 'date', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [editing, setEditing] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [addOpen, setAddOpen] = useState(true);
  const [confirmBulk, setConfirmBulk] = useState(false);

  const setFilter = (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); };

  const months = useMemo(() => [...new Set(data.transactions.map((t) => t.date.slice(0, 7)))].sort().reverse(), [data.transactions]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    let from = filters.from;
    let to = filters.to;
    if (filters.month) ({ start: from, end: to } = monthRange(filters.month));
    const list = data.transactions.filter((t) => {
      if (filters.type && t.type !== filters.type) return false;
      if (filters.category && (filters.category === '__none' ? t.categoryId || t.type === 'transfer' : t.categoryId !== filters.category)) return false;
      if (filters.account && t.account !== filters.account && t.toAccount !== filters.account) return false;
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      if (q) {
        const hay = `${t.description} ${t.notes || ''} ${(t.tags || []).join(' ')} ${catName(t.categoryId)} ${accName(t.account)} ${t.toAccount ? accName(t.toAccount) : ''} ${t.amount.toFixed(2)} ${t.registered || ''}`.toLowerCase();
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    const val = (t) => (sort.key === 'amount' ? (t.type === 'expense' ? -t.amount : t.amount) : sort.key === 'category' ? catName(t.categoryId) : sort.key === 'description' ? t.description.toLowerCase() : t.date);
    return list.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va < vb) return -dir;
      if (va > vb) return dir;
      return ((b.createdAt || 0) - (a.createdAt || 0)) * (sort.key === 'date' ? dir * -1 : 1);
    });
  }, [data.transactions, filters, sort, catName, accName]);

  const totals = useMemo(() => {
    let income = 0, expense = 0, transfers = 0;
    for (const t of filtered) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
      else transfers += t.amount;
    }
    return { income, expense, transfers, net: income - expense };
  }, [filtered]);

  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const pageRows = filtered.slice((page - 1) * perPage, page * perPage);

  // Drop selections that no longer exist.
  useEffect(() => {
    setSelected((s) => {
      const ids = new Set(data.transactions.map((t) => t.id));
      const n = new Set([...s].filter((id) => ids.has(id)));
      return n.size === s.size ? s : n;
    });
  }, [data.transactions]);

  const activeFilters = Object.entries(filters).filter(([, v]) => v).length;
  const toggleSort = (key) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }));
  const allOnPage = pageRows.length > 0 && pageRows.every((t) => selected.has(t.id));

  const remove = (ids) => {
    const undo = actions.deleteTransactions(ids);
    setSelected(new Set());
    toast(`Deleted ${ids.length} transaction${ids.length > 1 ? 's' : ''}`, { action: { label: 'Undo', onClick: undo }, duration: 7000 });
  };

  const SortHead = ({ k, children, className }) => (
    <th className={cx('px-3 py-2.5 font-medium', className)}>
      <button type="button" onClick={() => toggleSort(k)} className={cx('inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white', sort.key === k && 'text-slate-900 dark:text-white')}>
        {children}
        {sort.key === k && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );

  const exportFiltered = () => {
    downloadFile(`transactions-${filters.month || todayISO()}.csv`, transactionsToCSV(filtered, catName, accName), 'text/csv');
    toast(`Exported ${filtered.length} transactions`);
  };

  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle={`${data.transactions.length.toLocaleString()} transactions recorded`}
        actions={
          <>
            <Button icon={FileUp} onClick={openCsvImport}>Import bank CSV</Button>
            <Button icon={Download} onClick={exportFiltered} disabled={!filtered.length}>Export {activeFilters ? 'filtered' : 'all'}</Button>
          </>
        }
      />

      <Card className="mb-4">
        <button type="button" onClick={() => setAddOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-3.5 text-left" aria-expanded={addOpen}>
          <span className="text-[15px] font-semibold text-slate-900 dark:text-white">Quick add</span>
          <ChevronDown size={18} className={cx('text-slate-400 transition-transform', addOpen && 'rotate-180')} />
        </button>
        {addOpen && (
          <div className="border-t border-slate-100 px-5 pt-4 pb-5 dark:border-slate-800">
            <TransactionForm onSaved={(t) => toast(`Added ${t.description} · ${fmt(t.amount)}`)} />
          </div>
        )}
      </Card>

      <Card>
        {/* Filters */}
        <div className="space-y-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
              <Input className="pl-9" placeholder="Search description, notes, tags, amount…" value={filters.q} onChange={(e) => setFilter('q', e.target.value)} aria-label="Search transactions" />
            </div>
            <Select className="w-auto" value={filters.month} onChange={(e) => { setFilter('month', e.target.value); if (e.target.value) setFilters((f) => ({ ...f, from: '', to: '' })); }} aria-label="Month">
              <option value="">All months</option>
              {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
            </Select>
            <Select className="w-auto" value={filters.type} onChange={(e) => setFilter('type', e.target.value)} aria-label="Type">
              <option value="">All types</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
              <option value="transfer">Transfers</option>
            </Select>
            <Select className="w-auto" value={filters.category} onChange={(e) => setFilter('category', e.target.value)} aria-label="Category">
              <option value="">All categories</option>
              <optgroup label="Expense">{data.categories.filter((c) => c.type === 'expense').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              <optgroup label="Income">{data.categories.filter((c) => c.type === 'income').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              <option value="__none">Uncategorized</option>
            </Select>
            <AccountSelect className="w-auto max-w-[240px]" allowAll value={filters.account} onChange={(v) => setFilter('account', v)} aria-label="Account" />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs font-medium text-slate-500">Date range</span>
            <Input type="date" className="w-auto" value={filters.from} max={filters.to || undefined} onChange={(e) => { setFilter('from', e.target.value); setFilters((f) => ({ ...f, month: '' })); }} aria-label="From date" />
            <span className="text-slate-400">–</span>
            <Input type="date" className="w-auto" value={filters.to} min={filters.from || undefined} onChange={(e) => { setFilter('to', e.target.value); setFilters((f) => ({ ...f, month: '' })); }} aria-label="To date" />
            {activeFilters > 0 && <Button size="sm" variant="ghost" icon={X} onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}>Clear {activeFilters} filter{activeFilters > 1 ? 's' : ''}</Button>}
            <div className="ml-auto flex flex-wrap gap-2 text-xs tabular-nums">
              <Badge>{filtered.length.toLocaleString()} shown</Badge>
              <Badge tone="green">In {fmt(totals.income)}</Badge>
              <Badge tone="red">Out {fmt(totals.expense)}</Badge>
              <Badge tone={totals.net >= 0 ? 'blue' : 'amber'}>Net {fmt(totals.net, { sign: true })}</Badge>
              {totals.transfers > 0 && <Badge tone="slate">Transfers {fmt(totals.transfers)}</Badge>}
            </div>
          </div>
        </div>

        {/* Bulk actions */}
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-blue-50/70 px-4 py-2 text-sm dark:border-slate-800 dark:bg-blue-950/30">
            <span className="font-medium text-slate-800 dark:text-slate-200">{selected.size} selected</span>
            <Select
              className="h-8 w-auto text-xs"
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                const cat = data.categories.find((c) => c.id === e.target.value);
                const ids = data.transactions.filter((t) => selected.has(t.id) && t.type === cat.type).map((t) => t.id);
                actions.updateTransactions(ids, { categoryId: cat.id });
                toast(`Moved ${ids.length} to ${cat.name}${ids.length < selected.size ? ` (${selected.size - ids.length} skipped: different type)` : ''}`);
              }}
              aria-label="Set category for selected"
            >
              <option value="">Set category…</option>
              {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.type})</option>)}
            </Select>
            <Button size="sm" variant="dangerGhost" icon={Trash2} onClick={() => setConfirmBulk(true)}>Delete</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
          </div>
        )}

        {!filtered.length ? (
          <EmptyState icon={Receipt} title={data.transactions.length ? 'No transactions match these filters' : 'No transactions yet'}
            action={data.transactions.length ? <Button size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</Button> : <Button size="sm" icon={FileUp} onClick={openCsvImport}>Import a bank CSV</Button>}>
            {data.transactions.length ? 'Try widening the date range or clearing the search.' : 'Use Quick add above or import a statement.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-3 py-2.5">
                    <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label="Select page" checked={allOnPage}
                      onChange={(e) => setSelected((s) => { const n = new Set(s); pageRows.forEach((t) => (e.target.checked ? n.add(t.id) : n.delete(t.id))); return n; })} />
                  </th>
                  <SortHead k="date" className="w-[130px]">Date</SortHead>
                  <SortHead k="description">Description</SortHead>
                  <SortHead k="category" className="w-[170px]">Category</SortHead>
                  <th className="w-[150px] px-3 py-2.5 font-medium">Account</th>
                  <th className="w-[110px] px-3 py-2.5 font-medium">Type</th>
                  <SortHead k="amount" className="w-[130px] text-right">Amount</SortHead>
                  <th className="w-[84px] px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pageRows.map((t) =>
                  editing === t.id ? (
                    <EditRow key={t.id} tx={t} onDone={() => setEditing(null)} />
                  ) : (
                    <tr key={t.id} className={cx('group hover:bg-slate-50 dark:hover:bg-slate-800/40', selected.has(t.id) && 'bg-blue-50/50 dark:bg-blue-950/20')} onDoubleClick={() => setEditing(t.id)}>
                      <td className="px-3 py-2.5">
                        <input type="checkbox" className="h-4 w-4 accent-blue-600" aria-label={`Select ${t.description}`} checked={selected.has(t.id)}
                          onChange={(e) => setSelected((s) => { const n = new Set(s); e.target.checked ? n.add(t.id) : n.delete(t.id); return n; })} />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">{formatDate(t.date)}</td>
                      <td className="max-w-[340px] px-3 py-2.5">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-100" title={t.description}>{t.description}</div>
                        {(t.notes || t.tags?.length > 0) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {t.tags?.map((tag) => (
                              <button key={tag} type="button" onClick={() => setFilter('q', tag)} className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 text-[11px] text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300">
                                <Tag size={9} />{tag}
                              </button>
                            ))}
                            {t.notes && <span className="truncate text-xs text-slate-500 dark:text-slate-400" title={t.notes}>{t.notes}</span>}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {t.type === 'transfer' ? (
                          t.registered ? <Badge tone="violet">{t.registered}</Badge> : <span className="text-slate-400">—</span>
                        ) : (
                          <button type="button" onClick={() => setFilter('category', t.categoryId || '__none')} className="inline-flex max-w-full items-center gap-2 text-slate-700 hover:underline dark:text-slate-300">
                            <ColorDot color={catColor(t.categoryId)} size={8} /> <span className="truncate">{catName(t.categoryId)}</span>
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {t.type === 'transfer' ? <span className="inline-flex items-center gap-1" title={`${accName(t.account)} → ${accName(t.toAccount)}`}>{accName(t.account, { short: true })} <ArrowLeftRight size={11} className="shrink-0 text-slate-400" /> {accName(t.toAccount, { short: true })}</span> : <span title={accName(t.account)}>{accName(t.account, { short: true })}</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={t.type === 'income' ? 'green' : t.type === 'transfer' ? 'slate' : 'red'}>{t.type === 'income' ? 'Income' : t.type === 'transfer' ? 'Transfer' : t.amount < 0 ? 'Refund' : 'Expense'}</Badge>
                      </td>
                      <td className={cx('px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums', t.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : t.type === 'transfer' ? 'text-slate-500' : 'text-slate-900 dark:text-white')}>
                        {t.type === 'income' ? '+' : t.type === 'expense' && t.amount > 0 ? '−' : t.type === 'expense' ? '+' : ''}{fmt(Math.abs(t.amount))}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <IconButton icon={Pencil} label="Edit" size={14} onClick={() => setEditing(t.id)} />
                          <IconButton icon={Trash2} label="Delete" size={14} tone="danger" onClick={() => remove([t.id])} />
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span>Rows</span>
              <Select className="h-8 w-auto text-xs" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }} aria-label="Rows per page">
                {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
              <span className="hidden text-xs sm:inline">Tip: double-click a row to edit</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="mr-2 tabular-nums">{(page - 1) * perPage + 1}–{Math.min(page * perPage, filtered.length)} of {filtered.length}</span>
              <IconButton icon={ChevronLeft} label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} />
              <span className="tabular-nums">{page} / {pages}</span>
              <IconButton icon={ChevronRight} label="Next page" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} />
            </div>
          </div>
        )}
      </Card>

      <ConfirmDialog open={confirmBulk} onClose={() => setConfirmBulk(false)} onConfirm={() => remove([...selected])} title={`Delete ${selected.size} transactions?`} confirmLabel="Delete">
        <p>You can undo this from the notification that appears afterwards.</p>
      </ConfirmDialog>
    </>
  );
}
