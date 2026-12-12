import { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Building2, Camera, ChevronDown, ChevronRight, CreditCard, History, Landmark, Pencil, PieChart, Plus, RefreshCw, Trash2, Wallet } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { ACCOUNT_GROUPS, ACCOUNT_TYPES, LOAN_KINDS, REGISTERED_TYPES, accountType, isLiability } from '../lib/defaults.js';
import { daysBetween, formatDate, todayISO } from '../lib/dates.js';
import { accountAllocationItems, accountBalance, accountsToSnapshot, allocationByClass, holdingsSummary, snapshotTotals } from '../lib/finance.js';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressBar, Segmented, Select, StatCard, Toggle, cx, useToast } from '../components/ui.jsx';
import BankAvatar from '../components/BankAvatar.jsx';
import { AllocationBar } from '../components/Allocation.jsx';
import { AccountDetail, PortfolioView } from './Investments.jsx';

function parseMoney(v) {
  const n = parseFloat(String(v ?? '').replace(/[$,\s]/g, ''));
  return isFinite(n) ? n : NaN;
}

// ---------- Modals ----------

function AccountModal({ account, onClose }) {
  const { data, actions } = useStore();
  const { fmt } = useApp();
  const toast = useToast();
  const isNew = !account?.id;
  const current = account?.id ? accountBalance(account, data.transactions).balance : 0;
  const [f, setF] = useState(() => ({
    name: '', institution: '', type: 'chequing', registered: '', loanKind: 'student', limit: '', trackTransactions: true, archived: false,
    ...account,
    balance: account?.id ? String(current) : '',
    balanceDate: todayISO(),
  }));
  const [errors, setErrors] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reassign, setReassign] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const institutions = [...new Set(data.accounts.map((a) => a.institution).filter(Boolean))].sort();
  const liability = isLiability(f);
  const used = account?.id ? data.transactions.filter((t) => t.account === account.id || t.toAccount === account.id).length : 0;

  const save = () => {
    const e = {};
    if (!f.name.trim()) e.name = 'Required';
    const bal = f.balance === '' ? 0 : parseMoney(f.balance);
    if (!isFinite(bal)) e.balance = 'Enter a number';
    const limit = f.limit === '' || f.limit == null ? null : parseMoney(f.limit);
    if (limit != null && !isFinite(limit)) e.limit = 'Enter a number';
    setErrors(e);
    if (Object.keys(e).length) return;
    const balanceChanged = isNew || Math.abs(bal - current) > 0.004;
    actions.saveAccount({
      ...account,
      ...f,
      name: f.name.trim(),
      institution: f.institution.trim(),
      registered: f.type === 'investment' ? f.registered : '',
      loanKind: f.type === 'loan' ? f.loanKind : '',
      limit: f.type === 'credit' || f.type === 'loc' ? limit : null,
      // Only re-anchor the balance when it was actually changed.
      balance: balanceChanged ? bal : account.balance,
      balanceDate: balanceChanged ? f.balanceDate : account.balanceDate,
    });
    toast(isNew ? `Added ${f.name.trim()}` : `Saved ${f.name.trim()}`);
    onClose();
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={isNew ? 'Add account' : `Edit ${account.name}`}
        subtitle={isNew ? 'Bank accounts, credit cards, investments, loans — anything with a balance.' : undefined}
        size="md"
        footer={
          <>
            {!isNew && <Button variant="dangerGhost" icon={Trash2} className="mr-auto" onClick={() => setConfirmDelete(true)} disabled={data.accounts.length <= 1}>Delete</Button>}
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={save}>{isNew ? 'Add account' : 'Save'}</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Bank / institution" hint="Accounts are grouped by this">
            <Input list="institution-list" value={f.institution} onChange={(e) => set('institution', e.target.value)} placeholder="e.g. TD, RBC, Amex" />
            <datalist id="institution-list">{institutions.map((i) => <option key={i} value={i} />)}</datalist>
          </Field>
          <Field label="Account name" error={errors.name}>
            <Input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Everyday Chequing" />
          </Field>
          <Field label="Type">
            <Select value={f.type} onChange={(e) => set('type', e.target.value)}>
              {ACCOUNT_GROUPS.map((g) => (
                <optgroup key={g} label={g}>
                  {ACCOUNT_TYPES.filter((t) => t.group === g).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          {f.type === 'investment' && (
            <Field label="Registered account?" hint="Transfers into it count toward contribution room">
              <Select value={f.registered} onChange={(e) => set('registered', e.target.value)}>
                <option value="">Non-registered</option>
                {REGISTERED_TYPES.map((r) => <option key={r} value={r}>{r}</option>)}
              </Select>
            </Field>
          )}
          {f.type === 'loan' && (
            <Field label="Loan type">
              <Select value={f.loanKind} onChange={(e) => set('loanKind', e.target.value)}>
                {LOAN_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </Select>
            </Field>
          )}
          {(f.type === 'credit' || f.type === 'loc') && (
            <Field label="Credit limit" error={errors.limit} hint="Optional — shows how much of it you're using">
              <Input inputMode="decimal" className="tnum" value={f.limit ?? ''} onChange={(e) => set('limit', e.target.value)} placeholder="e.g. 5,000" />
            </Field>
          )}
          <Field label={liability ? 'Amount owed' : 'Current balance'} error={errors.balance} hint={liability ? 'Enter what you owe as a positive number' : 'Negative if overdrawn'}>
            <Input inputMode="decimal" className="tnum" value={f.balance} onChange={(e) => set('balance', e.target.value)} placeholder="0.00" />
          </Field>
          <Field label="Balance as of">
            <Input type="date" value={f.balanceDate} max={todayISO()} onChange={(e) => set('balanceDate', e.target.value)} />
          </Field>
          <div className="space-y-3 rounded-lg border border-slate-200 p-3 sm:col-span-2 dark:border-slate-800">
            <Toggle
              checked={f.trackTransactions !== false}
              onChange={(v) => set('trackTransactions', v)}
              label="Keep balance updated from transactions"
              description={liability
                ? 'Purchases you log on this card add to the amount owed; payments reduce it.'
                : 'Income and transfers in raise the balance; expenses and transfers out lower it. Turn off for investments you only update by hand.'}
            />
            {!isNew && <Toggle checked={!!f.archived} onChange={(v) => set('archived', v)} label="Archive (closed account)" description="Hidden from pickers and totals; its history stays." />}
          </div>
          {!isNew && current !== Number(account.balance) && (
            <p className="text-xs text-slate-500 sm:col-span-2">
              Last set to {fmt(account.balance)} on {formatDate(account.balanceDate)}; transactions since then bring it to {fmt(current)}.
            </p>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete ${account?.name}?`}
        confirmLabel="Delete account"
        onConfirm={() => { actions.deleteAccount(account.id, reassign || undefined); toast(`Deleted ${account.name}`); onClose(); }}
      >
        {used > 0 ? (
          <>
            <p>{used} transaction{used > 1 ? 's use' : ' uses'} this account. Move {used > 1 ? 'them' : 'it'} to:</p>
            <Select value={reassign} onChange={(e) => setReassign(e.target.value)}>
              <option value="">{data.accounts.find((a) => a.id !== account?.id)?.name} (first account)</option>
              {data.accounts.filter((a) => a.id !== account?.id).map((a) => <option key={a.id} value={a.id}>{a.institution ? `${a.institution} · ` : ''}{a.name}</option>)}
            </Select>
            <p className="text-xs">Tip: if the account is closed, archiving keeps its history intact instead.</p>
          </>
        ) : <p>No transactions use this account.</p>}
      </ConfirmDialog>
    </>
  );
}

function UpdateBalanceModal({ account, onClose }) {
  const { data, actions } = useStore();
  const { fmt } = useApp();
  const toast = useToast();
  const current = accountBalance(account, data.transactions).balance;
  const [value, setValue] = useState(String(current));
  const [date, setDate] = useState(todayISO());
  const liability = isLiability(account);
  const n = parseMoney(value);
  const diff = isFinite(n) ? n - current : 0;
  const save = () => {
    if (!isFinite(n)) return;
    actions.setAccountBalance(account.id, n, date);
    toast(`${account.name} ${liability ? 'owed' : 'balance'} set to ${fmt(n)}`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`Update ${account.name}`} subtitle={account.institution || accountType(account.type).label}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} disabled={!isFinite(n)}>Save balance</Button></>}>
      <div className="space-y-3" onKeyDown={(e) => e.key === 'Enter' && save()}>
        <p className="text-sm text-slate-600 dark:text-slate-300">Enter the {liability ? 'amount owed' : 'balance'} shown in your banking app. Ledger currently thinks it's <strong className="tabular-nums">{fmt(current)}</strong>.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={liability ? 'Amount owed' : 'Balance'}><Input inputMode="decimal" className="tnum" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          <Field label="As of"><Input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {isFinite(n) && Math.abs(diff) >= 0.01 && (
          <p className="text-xs text-slate-500 tabular-nums">Change: <span className={diff > 0 !== liability ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>{fmt(diff, { sign: true })}</span></p>
        )}
        {account.trackTransactions !== false && <p className="text-xs text-slate-500">Transactions you log after this keep it up to date automatically.</p>}
      </div>
    </Modal>
  );
}

// ---------- Rows & sections ----------

function AccountRow({ acc, info, onEdit, onUpdate }) {
  const { fmt, navigate } = useApp();
  const { actions } = useStore();
  const liability = isLiability(acc);
  const type = accountType(acc.type);
  const age = acc.balanceDate ? daysBetween(acc.balanceDate, todayISO()) : null;
  const stale = age != null && age > 30 && acc.trackTransactions === false;
  const util = acc.limit ? (info.balance / acc.limit) * 100 : null;
  const hs = acc.type === 'investment' ? holdingsSummary(acc, info.balance) : null;
  const alloc = hs?.holdings.length ? allocationByClass(accountAllocationItems(hs)) : null;
  const open = () => navigate('accounts', { id: acc.id });
  return (
    <li className={cx('group flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]', acc.archived && 'opacity-60')}>
      <div className="min-w-[180px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={open} className="font-medium text-slate-900 hover:text-blue-600 hover:underline dark:text-white dark:hover:text-blue-400">{acc.name}</button>
          <Badge>{acc.type === 'loan' ? LOAN_KINDS.find((k) => k.id === acc.loanKind)?.label || type.label : type.label}</Badge>
          {acc.registered && <Badge tone="violet">{acc.registered}</Badge>}
          {acc.archived && <Badge tone="amber">Archived</Badge>}
        </div>
        <div className={cx('mt-0.5 text-xs', stale ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400')}>
          {!acc.balanceDate ? 'Balance not set yet' : (
            <>
              Updated {age === 0 ? 'today' : age === 1 ? 'yesterday' : stale ? `${age} days ago` : formatDate(acc.balanceDate, { month: 'short', day: 'numeric' })}
              {info.count > 0 && ` · ${fmt(info.delta, { sign: true })} from ${info.count} transaction${info.count > 1 ? 's' : ''} since`}
              {acc.trackTransactions === false && ' · updated manually'}
            </>
          )}
        </div>
        {alloc && (
          <button type="button" onClick={open} className="mt-2 block w-full max-w-xs text-left" title="See holdings">
            <AllocationBar allocation={alloc} height={6} />
            <div className="mt-1 text-[11px] text-slate-500">{hs.holdings.length} holding{hs.holdings.length === 1 ? '' : 's'} · {alloc.slice(0, 2).map((a) => `${a.pct.toFixed(0)}% ${a.label.split(' /')[0].toLowerCase()}`).join(', ')}</div>
          </button>
        )}
        {acc.type === 'investment' && !alloc && !acc.archived && (
          <button type="button" onClick={open} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"><PieChart size={12} /> Add holdings to see what it's invested in</button>
        )}
        {util != null && (
          <div className="mt-2 max-w-xs">
            <ProgressBar pct={util} status={util >= 75 ? 'over' : util >= 30 ? 'warn' : 'ok'} height="h-1.5" />
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">{util.toFixed(0)}% of {fmt(acc.limit, { decimals: 0 })} limit used · {fmt(Math.max(0, acc.limit - info.balance), { decimals: 0 })} available</div>
          </div>
        )}
      </div>
      <div className="text-right">
        <div className={cx('text-lg font-semibold tabular-nums', liability && info.balance > 0 ? 'text-red-600 dark:text-red-400' : info.balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>
          {liability && info.balance > 0 ? '−' : ''}{fmt(Math.abs(info.balance))}
        </div>
        {liability && <div className="text-[11px] text-slate-500">{info.balance > 0 ? 'owed' : info.balance < 0 ? 'credit balance' : 'paid off'}</div>}
      </div>
      <div className="flex items-center gap-0.5">
        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={onUpdate}>Update</Button>
        <IconButton icon={History} label="View transactions" size={15} onClick={() => navigate('transactions', { account: acc.id })} />
        <IconButton icon={Pencil} label="Edit account" size={15} onClick={onEdit} />
        <IconButton icon={acc.archived ? ArchiveRestore : Archive} label={acc.archived ? 'Restore' : 'Archive'} size={15} onClick={() => actions.saveAccount({ ...acc, archived: !acc.archived })} />
        <IconButton icon={ChevronRight} label="Open account" size={16} onClick={open} />
      </div>
    </li>
  );
}

export default function Accounts({ params = {} }) {
  const [editing, setEditing] = useState(null);
  const [updating, setUpdating] = useState(null);
  const { data } = useStore();
  const modals = (
    <>
      {editing && <AccountModal account={editing.id ? data.accounts.find((a) => a.id === editing.id) || editing : undefined} onClose={() => setEditing(null)} />}
      {updating && <UpdateBalanceModal account={data.accounts.find((a) => a.id === updating.id) || updating} onClose={() => setUpdating(null)} />}
    </>
  );
  if (params.id) return <><AccountDetail id={params.id} onEdit={setEditing} onUpdate={setUpdating} />{modals}</>;
  if (params.view === 'portfolio') return <PortfolioView />;
  return <AccountList setEditing={setEditing} setUpdating={setUpdating} modals={modals} />;
}

function AccountList({ setEditing, setUpdating, modals }) {
  const { data, actions } = useStore();
  const { fmt, fmt0, navigate } = useApp();
  const toast = useToast();
  const [groupBy, setGroupBy] = useState('bank');
  const [showArchived, setShowArchived] = useState(false);

  const rows = useMemo(() => data.accounts.map((a) => ({ acc: a, info: accountBalance(a, data.transactions) })), [data.accounts, data.transactions]);
  const active = rows.filter((r) => !r.acc.archived);
  const archived = rows.filter((r) => r.acc.archived);

  const sumWhere = (pred) => active.filter((r) => pred(r.acc)).reduce((s, r) => s + r.info.balance, 0);
  const cash = sumWhere((a) => ['chequing', 'savings', 'cash'].includes(a.type));
  const invest = sumWhere((a) => a.type === 'investment');
  const cards = active.filter((r) => r.acc.type === 'credit');
  const cardOwed = cards.reduce((s, r) => s + r.info.balance, 0);
  const cardLimit = cards.reduce((s, r) => s + (Number(r.acc.limit) || 0), 0);
  const otherDebt = sumWhere((a) => isLiability(a) && a.type !== 'credit');
  const otherAssets = sumWhere((a) => ['property', 'asset'].includes(a.type));
  const net = cash + invest + otherAssets - cardOwed - otherDebt;
  const banks = new Set(active.map((r) => r.acc.institution).filter(Boolean)).size;
  const hasPlaceholders = data.accounts.some((a) => a.placeholder);

  const groups = useMemo(() => {
    const m = new Map();
    for (const r of active) {
      const key = groupBy === 'bank' ? r.acc.institution || 'Other accounts' : accountType(r.acc.type).group;
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(r);
    }
    const order = groupBy === 'type' ? ACCOUNT_GROUPS : [...m.keys()].sort((a, b) => (a === 'Other accounts' ? 1 : b === 'Other accounts' ? -1 : a.localeCompare(b)));
    return order.filter((k) => m.has(k)).map((k) => {
      const list = m.get(k).sort((a, b) => ACCOUNT_TYPES.findIndex((t) => t.id === a.acc.type) - ACCOUNT_TYPES.findIndex((t) => t.id === b.acc.type) || a.acc.name.localeCompare(b.acc.name));
      const total = list.reduce((s, r) => s + (isLiability(r.acc) ? -r.info.balance : r.info.balance), 0);
      return { key: k, list, total };
    });
  }, [active, groupBy]);

  const saveSnapshot = () => {
    const snap = accountsToSnapshot(data.accounts, data.transactions);
    actions.saveSnapshot({ date: todayISO(), ...snap });
    toast(`Net worth snapshot saved: ${fmt(snapshotTotals(snap).net)}`, { action: { label: 'View', onClick: () => navigate('goals') } });
  };

  const investCount = active.filter((r) => r.acc.type === 'investment').length;
  const kpis = [
    { label: 'Cash & savings', value: fmt0(cash), sub: `${active.filter((r) => ['chequing', 'savings', 'cash'].includes(r.acc.type)).length} accounts`, icon: Wallet, chip: 'green' },
    { label: 'Investments', value: fmt0(invest), sub: investCount ? <button type="button" onClick={() => navigate('accounts', { view: 'portfolio' })} className="font-medium text-blue-600 hover:underline dark:text-blue-400">{investCount} account{investCount > 1 ? 's' : ''} · View portfolio →</button> : 'No accounts yet', icon: Landmark, chip: 'violet' },
    { label: 'Credit cards owed', value: fmt0(cardOwed), sub: cardLimit ? `${((cardOwed / cardLimit) * 100).toFixed(0)}% of ${fmt0(cardLimit)} total limit` : `${cards.length} cards`, icon: CreditCard, chip: 'orange', tone: cardOwed > 0 ? 'text-red-600 dark:text-red-400' : '' },
    { label: 'Net balance', value: fmt0(net), sub: `${active.length} accounts${banks ? ` at ${banks} institution${banks > 1 ? 's' : ''}` : ''}${otherDebt ? ` · ${fmt0(otherDebt)} in loans` : ''}`, icon: Building2, chip: 'blue', tone: net < 0 ? 'text-red-600 dark:text-red-400' : '' },
  ];

  return (
    <>
      <PageHeader
        title="Accounts"
        subtitle="Balances across all your banks, cards, investments and loans."
        actions={
          <>
            <Segmented size="sm" value={groupBy} onChange={setGroupBy} options={[{ value: 'bank', label: 'By bank' }, { value: 'type', label: 'By type' }]} />
            {investCount > 0 && <Button icon={PieChart} onClick={() => navigate('accounts', { view: 'portfolio' })}>Portfolio</Button>}
            <Button icon={Camera} onClick={saveSnapshot} title="Record today's balances on the net worth chart">Save net worth snapshot</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add account</Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <StatCard key={k.label} label={k.label} value={k.value} icon={k.icon} tone={k.chip} valueClass={cx('text-2xl', k.tone)}>{k.sub}</StatCard>
        ))}
      </div>

      {hasPlaceholders && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
          <Building2 size={16} className="shrink-0" />
          <span className="flex-1">The generic starter accounts (Chequing, Credit Card, Savings, Investment) are placeholders. Edit them to match your real banks — existing transactions move with them — or add new accounts.</span>
        </div>
      )}

      {!active.length ? (
        <Card className="mt-4"><EmptyState icon={Wallet} title="No active accounts" action={<Button size="sm" icon={Plus} onClick={() => setEditing({})}>Add account</Button>} /></Card>
      ) : (
        <div className="mt-4 space-y-4">
          {groups.map((g) => (
            <Card key={g.key}>
              <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                {groupBy === 'bank' && <BankAvatar name={g.key} size={32} />}
                <h2 className="flex-1 text-[15px] font-semibold text-slate-900 dark:text-white">{g.key}</h2>
                <span className={cx('text-sm font-semibold tabular-nums', g.total < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200')}>{fmt(g.total)}</span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {g.list.map((r) => <AccountRow key={r.acc.id} acc={r.acc} info={r.info} onEdit={() => setEditing(r.acc)} onUpdate={() => setUpdating(r.acc)} />)}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <Card className="mt-4">
          <button type="button" onClick={() => setShowArchived((v) => !v)} className="flex w-full items-center justify-between px-5 py-3 text-left text-sm font-medium text-slate-600 dark:text-slate-300" aria-expanded={showArchived}>
            {archived.length} archived account{archived.length > 1 ? 's' : ''}
            <ChevronDown size={16} className={cx('transition-transform', showArchived && 'rotate-180')} />
          </button>
          {showArchived && (
            <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
              {archived.map((r) => <AccountRow key={r.acc.id} acc={r.acc} info={r.info} onEdit={() => setEditing(r.acc)} onUpdate={() => setUpdating(r.acc)} />)}
            </ul>
          )}
        </Card>
      )}

      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
        Tip: click <strong>Update</strong> whenever you check your banking app. For accounts that track transactions, anything you log afterwards keeps the balance current.
        Use <strong>Save net worth snapshot</strong> once a month to chart your progress.
      </p>

      {modals}
    </>
  );
}
