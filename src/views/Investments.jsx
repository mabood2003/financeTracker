import { useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, ChevronRight, Coins, History, Layers, Pencil, PieChart as PieIcon, Plus, RefreshCw, Trash2, TrendingDown, TrendingUp, Wallet,
} from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { ASSET_CLASSES, LOAN_KINDS, accountType, assetClass, isLiability } from '../lib/defaults.js';
import { daysBetween, formatDate, todayISO } from '../lib/dates.js';
import { accountAllocationItems, accountBalance, allocationByClass, holdingsSummary, portfolioSummary, txEffect } from '../lib/finance.js';
import { parseAmount, round2 } from '../lib/format.js';
import { Badge, Button, Card, CardHeader, EmptyState, Field, IconButton, Input, Modal, Select, StatCard, cx, useToast } from '../components/ui.jsx';
import BankAvatar from '../components/BankAvatar.jsx';
import { AllocationBar, AllocationDonut, AllocationLegend, useClassColor } from '../components/Allocation.jsx';

/** Asset class for well-known Canadian-listed tickers, so most holdings classify themselves. */
const KNOWN_CLASSES = {
  'all-in-one': ['XEQT', 'VEQT', 'ZEQT', 'HEQT', 'XGRO', 'VGRO', 'ZGRO', 'XBAL', 'VBAL', 'ZBAL', 'XCNS', 'VCNS', 'XINC', 'VRIF', 'VCIP'],
  'us-equity': ['VFV', 'XUS', 'ZSP', 'XUU', 'VUN', 'VUS', 'QQC', 'ZQQ', 'XQQ', 'HXS', 'VOO', 'VTI', 'SPY', 'QQQ', 'IVV', 'SCHD', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'GOOG', 'META', 'TSLA'],
  'ca-equity': ['XIC', 'VCN', 'ZCN', 'XIU', 'HXT', 'ZEB', 'XEI', 'VDY', 'ZDV', 'RY', 'TD', 'BNS', 'BMO', 'CM', 'ENB', 'CNR', 'CP', 'SHOP', 'SU', 'BCE', 'T', 'CNQ', 'BN', 'ATD'],
  'intl-equity': ['XEF', 'VIU', 'ZEA', 'XAW', 'VXC', 'XEC', 'VEE', 'ZEM', 'VEA', 'VXUS', 'IEFA'],
  bonds: ['ZAG', 'VAB', 'XBB', 'XSB', 'VSB', 'ZFL', 'ZST', 'XHY', 'BND', 'AGG'],
  cash: ['CASH', 'PSA', 'HSAV', 'ZMMK', 'CSAV', 'HISA', 'MNY', 'GIC'],
  crypto: ['BTC', 'ETH', 'SOL', 'BTCX.B', 'ETHX.B', 'BTCC.B', 'EBIT', 'FBTC', 'QBTC'],
  'real-estate': ['XRE', 'ZRE', 'VRE', 'REI.UN', 'CAR.UN'],
};
const SYMBOL_CLASS = Object.fromEntries(Object.entries(KNOWN_CLASSES).flatMap(([cls, list]) => list.map((s) => [s, cls])));

const num = (v) => {
  if (v === '' || v == null) return null;
  const n = parseAmount(v);
  return n == null || !isFinite(n) ? null : n;
};

function GainText({ value, pct, className }) {
  const { fmt } = useApp();
  if (value == null) return <span className="text-slate-400">—</span>;
  const up = value >= 0;
  return (
    <span className={cx('tabular-nums', up ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400', className)}>
      {fmt(value, { decimals: 0, sign: true })}{pct != null && <span className="ml-1 text-xs opacity-80">({up ? '+' : '−'}{Math.abs(pct).toFixed(1)}%)</span>}
    </span>
  );
}

// ---------- Holdings editor ----------

export function HoldingsModal({ account, balance, onClose }) {
  const { data, actions } = useStore();
  const { fmt } = useApp();
  const toast = useToast();
  const summary = holdingsSummary(account, balance);
  const blank = () => ({ key: Math.random().toString(36).slice(2), symbol: '', name: '', assetClass: '', units: '', price: '', value: '', bookCost: '' });
  const [rows, setRows] = useState(() =>
    summary.holdings.length
      ? summary.holdings.map((h) => ({
          key: h.id, id: h.id, symbol: h.symbol || '', name: h.name || '', assetClass: h.assetClass || 'other',
          units: h.units ?? '', price: h.price ?? '', value: h.units != null && h.price != null ? '' : String(h.value), bookCost: h.bookCost ?? '',
        }))
      : [blank()]
  );
  const [cash, setCash] = useState(() => (summary.holdings.length ? String(Math.max(0, summary.cash)) : ''));
  const [errors, setErrors] = useState({});

  // Symbols you already hold elsewhere: reuse their name, class and price.
  const known = useMemo(() => {
    const m = new Map();
    for (const a of data.accounts) for (const h of a.holdings || []) if (h.symbol && !m.has(h.symbol)) m.set(h.symbol, h);
    return m;
  }, [data.accounts]);

  const setRow = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const onSymbol = (r, raw) => {
    const symbol = raw.toUpperCase();
    const patch = { symbol };
    const k = known.get(symbol);
    if (k) {
      if (!r.name) patch.name = k.name;
      if (!r.assetClass) patch.assetClass = k.assetClass;
      if (r.price === '' && k.price != null) patch.price = String(k.price);
    } else if (!r.assetClass && SYMBOL_CLASS[symbol]) patch.assetClass = SYMBOL_CLASS[symbol];
    setRow(r.key, patch);
  };

  const rowValue = (r) => {
    const u = num(r.units);
    const p = num(r.price);
    return u != null && p != null ? round2(u * p) : num(r.value) ?? 0;
  };
  const filled = rows.filter((r) => r.symbol.trim() || r.name.trim() || num(r.value) != null || num(r.units) != null);
  const holdingsTotal = filled.reduce((s, r) => s + rowValue(r), 0);
  const cashN = num(cash) ?? 0;
  const newTotal = round2(holdingsTotal + cashN);
  const diff = newTotal - balance;

  const save = () => {
    const e = {};
    for (const r of filled) {
      if (!r.symbol.trim() && !r.name.trim()) e[r.key] = 'Add a symbol or a name';
      else if (!(rowValue(r) > 0)) e[r.key] = 'Enter units × price, or a market value';
    }
    if (cash !== '' && num(cash) == null) e.cash = 'Enter a number';
    setErrors(e);
    if (Object.keys(e).length) return;
    actions.saveHoldings(account.id, filled.map((r) => ({
      id: r.id, symbol: r.symbol, name: r.name, assetClass: r.assetClass || 'other',
      units: num(r.units), price: num(r.price), value: rowValue(r), bookCost: num(r.bookCost),
    })), cashN);
    toast(`${account.name}: ${filled.length} holding${filled.length === 1 ? '' : 's'} saved · balance ${fmt(newTotal)}`);
    onClose();
  };

  const COLS = 'sm:grid-cols-[88px_minmax(0,1fr)_150px_84px_92px_104px_96px_32px]';
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`Holdings · ${account.name}`}
      subtitle="What this account is invested in. Enter units × price, or just the market value from your brokerage app."
      footer={
        <>
          <div className="mr-auto text-sm tabular-nums">
            New balance <span className="font-semibold text-slate-900 dark:text-white">{fmt(newTotal)}</span>
            {Math.abs(diff) >= 0.01 && <span className="ml-2 text-xs text-slate-500">({fmt(diff, { sign: true })} vs. current {fmt(balance)})</span>}
          </div>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>Save holdings</Button>
        </>
      }
    >
      <datalist id="holding-symbols">
        {[...new Set([...known.keys(), ...Object.keys(SYMBOL_CLASS)])].map((s) => <option key={s} value={s} />)}
      </datalist>
      <div className={cx('hidden gap-2 px-1 pb-1.5 text-[11px] font-medium text-slate-500 sm:grid', COLS)}>
        <span>Symbol</span><span>Name</span><span>Asset class</span><span className="text-right">Units</span><span className="text-right">Price</span><span className="text-right">Market value</span><span className="text-right">Book cost</span><span />
      </div>
      <ul className="space-y-2">
        {rows.map((r) => {
          const auto = num(r.units) != null && num(r.price) != null;
          return (
            <li key={r.key} className="rounded-xl border border-slate-200 p-2 sm:border-0 sm:p-0 dark:border-white/10">
              <div className={cx('grid grid-cols-2 items-start gap-2', COLS)}>
                <Input aria-label="Symbol" list="holding-symbols" value={r.symbol} onChange={(e) => onSymbol(r, e.target.value)} placeholder="XEQT" className="w-full font-medium uppercase" />
                <Input aria-label="Name" value={r.name} onChange={(e) => setRow(r.key, { name: e.target.value })} placeholder="Name (optional with a symbol)" />
                <Select aria-label="Asset class" value={r.assetClass || 'other'} onChange={(e) => setRow(r.key, { assetClass: e.target.value })} className="col-span-2 sm:col-span-1">
                  {ASSET_CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
                <span className="col-span-2 -mb-1 px-1 text-[11px] font-medium text-slate-500 sm:hidden">Units · Price</span>
                <Input aria-label="Units" inputMode="decimal" className="tnum w-full text-right" value={r.units} onChange={(e) => setRow(r.key, { units: e.target.value })} placeholder="Units" />
                <Input aria-label="Price" inputMode="decimal" className="tnum w-full text-right" value={r.price} onChange={(e) => setRow(r.key, { price: e.target.value })} placeholder="Price" />
                <span className="col-span-2 -mb-1 px-1 text-[11px] font-medium text-slate-500 sm:hidden">Market value · Book cost</span>
                <Input aria-label="Market value" inputMode="decimal" className="tnum w-full text-right" disabled={auto} value={auto ? rowValue(r).toFixed(2) : r.value} onChange={(e) => setRow(r.key, { value: e.target.value })} placeholder="Value" />
                <Input aria-label="Book cost" inputMode="decimal" className="tnum w-full text-right" value={r.bookCost} onChange={(e) => setRow(r.key, { bookCost: e.target.value })} placeholder="Optional" />
                <IconButton icon={Trash2} label="Remove holding" tone="danger" size={15} onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))} />
              </div>
              {errors[r.key] && <p className="mt-1 px-1 text-xs text-red-600 dark:text-red-400">{errors[r.key]}</p>}
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <Button size="sm" icon={Plus} onClick={() => setRows((rs) => [...rs, blank()])}>Add holding</Button>
        <Field label="Cash in this account (not invested)" error={errors.cash} className="w-56">
          <Input inputMode="decimal" className="tnum text-right" value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0.00" />
        </Field>
      </div>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Saving sets this account's balance to holdings + cash as of today. Book cost (what you paid in total, often called ACB) is optional — add it to see gains.
        Known tickers like XEQT, VFV or ZAG pick their asset class automatically.
      </p>
    </Modal>
  );
}

// ---------- Account detail ----------

function RecentForAccount({ acc }) {
  const { data } = useStore();
  const { fmt, navigate, catName, accName } = useApp();
  const list = useMemo(
    () => data.transactions.filter((t) => t.account === acc.id || t.toAccount === acc.id).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 8),
    [data.transactions, acc.id]
  );
  return (
    <Card>
      <CardHeader title="Recent activity" subtitle="Transactions in or out of this account"
        actions={list.length > 0 && <Button size="sm" variant="ghost" icon={History} onClick={() => navigate('transactions', { account: acc.id })}>View all</Button>} />
      {!list.length ? (
        <EmptyState icon={History} title="No transactions yet">Transactions you log against this account appear here.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 px-2 pb-2 dark:divide-white/[0.06]">
          {list.map((t) => {
            const e = txEffect(t, { ...acc, type: 'chequing' }); // show money in/out of the account itself
            const other = t.type === 'transfer' ? (t.account === acc.id ? `To ${accName(t.toAccount, { short: true })}` : `From ${accName(t.account, { short: true })}`) : catName(t.categoryId);
            return (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-800 dark:text-slate-200">{t.description || '—'}</div>
                  <div className="text-xs text-slate-500">{formatDate(t.date, { month: 'short', day: 'numeric', year: t.date.slice(0, 4) === todayISO().slice(0, 4) ? undefined : 'numeric' })} · {other}</div>
                </div>
                <span className={cx('font-medium tabular-nums', e > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white')}>{fmt(e, { sign: true })}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function HoldingsTable({ summary, balance }) {
  const color = useClassColor();
  const { fmt, fmt0 } = useApp();
  const rows = [...summary.holdings].sort((a, b) => b.value - a.value);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm tabular-nums">
        <thead className="border-y border-slate-100 text-left text-xs text-slate-500 dark:border-white/[0.06]">
          <tr>
            <th className="py-2 pr-3 pl-5 font-medium">Holding</th>
            <th className="px-3 py-2 text-right font-medium">Units</th>
            <th className="px-3 py-2 text-right font-medium">Price</th>
            <th className="px-3 py-2 text-right font-medium">Value</th>
            <th className="w-28 px-3 py-2 font-medium">Weight</th>
            <th className="px-5 py-2 text-right font-medium">Gain</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {rows.map((h) => {
            const w = balance > 0 ? (h.value / balance) * 100 : 0;
            const gain = h.bookCost ? h.value - h.bookCost : null;
            return (
              <tr key={h.id}>
                <td className="px-5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: color(h.assetClass) }} />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white">{h.symbol || h.name}</div>
                      <div className="max-w-[190px] truncate text-xs text-slate-500" title={h.name}>{h.symbol && h.name ? `${h.name} · ` : ''}{assetClass(h.assetClass).label}</div>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">{h.units != null ? h.units.toLocaleString(undefined, { maximumFractionDigits: 6 }) : '—'}</td>
                <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">{h.price != null ? fmt(h.price) : '—'}</td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-white">{fmt(h.value)}</td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-white/[0.06]"><div className="h-full rounded-full" style={{ width: `${Math.min(100, w)}%`, background: color(h.assetClass) }} /></div>
                    <span className="w-11 text-right text-xs text-slate-500">{w.toFixed(1)}%</span>
                  </div>
                </td>
                <td className="px-5 py-2.5 text-right"><GainText value={gain} pct={gain != null ? (gain / h.bookCost) * 100 : null} /></td>
              </tr>
            );
          })}
          {summary.cash !== 0 && (
            <tr>
              <td className="px-5 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: color('cash') }} />
                  <div><div className="font-semibold text-slate-900 dark:text-white">Cash</div><div className="text-xs text-slate-500">Not invested</div></div>
                </div>
              </td>
              <td className="px-3 py-2.5 text-right text-slate-400">—</td>
              <td className="px-3 py-2.5 text-right text-slate-400">—</td>
              <td className={cx('px-3 py-2.5 text-right font-semibold', summary.cash < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{fmt(summary.cash)}</td>
              <td className="px-3 py-2.5 text-xs text-slate-500">{balance > 0 && summary.cash > 0 ? `${((summary.cash / balance) * 100).toFixed(1)}%` : ''}</td>
              <td className="px-5 py-2.5" />
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 dark:border-white/10">
            <td className="px-5 py-2.5 font-medium text-slate-700 dark:text-slate-200">Total</td>
            <td colSpan={2} />
            <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-white">{fmt0(balance)}</td>
            <td />
            <td className="px-5 py-2.5 text-right"><GainText value={summary.gain} pct={summary.gainPct} /></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function InvestmentSection({ acc, balance }) {
  const { fmt, fmt0 } = useApp();
  const [editing, setEditing] = useState(false);
  const summary = holdingsSummary(acc, balance);
  const allocation = allocationByClass(accountAllocationItems(summary));
  const age = acc.holdingsDate ? daysBetween(acc.holdingsDate, todayISO()) : null;

  if (!summary.holdings.length) {
    return (
      <>
        <Card className="mt-4">
          <EmptyState icon={PieIcon} title="What's in this account?" action={<Button variant="primary" icon={Plus} onClick={() => setEditing(true)}>Add holdings</Button>}>
            Add the ETFs, stocks or funds you hold (from your brokerage app) to see how your money is split across asset classes, what each one is worth, and your gains.
          </EmptyState>
        </Card>
        {editing && <HoldingsModal account={acc} balance={balance} onClose={() => setEditing(false)} />}
      </>
    );
  }
  return (
    <>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Invested" value={fmt0(summary.invested)} icon={Layers} tone="blue">{summary.holdings.length} holding{summary.holdings.length === 1 ? '' : 's'}</StatCard>
        <StatCard label="Cash" value={fmt0(summary.cash)} icon={Coins} tone={summary.cash < -1 ? 'red' : 'green'} valueClass={summary.cash < -1 ? 'text-red-600 dark:text-red-400' : ''}>
          {summary.cash < -1 ? <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400"><AlertTriangle size={12} /> Holdings exceed the balance — update prices or the balance</span>
            : balance > 0 ? `${((Math.max(0, summary.cash) / balance) * 100).toFixed(1)}% of the account` : 'Not invested'}
        </StatCard>
        <StatCard label="Total gain" value={summary.gain == null ? '—' : fmt(summary.gain, { decimals: 0, sign: true })} icon={summary.gain != null && summary.gain < 0 ? TrendingDown : TrendingUp}
          tone={summary.gain == null ? 'slate' : summary.gain >= 0 ? 'green' : 'red'}
          valueClass={summary.gain == null ? '' : summary.gain >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
          {summary.gain == null ? 'Add book cost to see gains' : `${summary.gainPct >= 0 ? '+' : '−'}${Math.abs(summary.gainPct).toFixed(1)}% on ${fmt0(summary.costBasis)} cost${summary.costCoverage < 1 ? ' (some holdings)' : ''}`}
        </StatCard>
        <StatCard label="Largest asset class" value={allocation[0] ? `${allocation[0].pct.toFixed(0)}%` : '—'} icon={PieIcon} tone="violet">{allocation[0]?.label}</StatCard>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Allocation" subtitle="By asset class, including cash" />
          <div className="px-5 pb-5">
            <AllocationDonut allocation={allocation} total={balance} label="Account value" />
            <div className="mt-4"><AllocationLegend allocation={allocation} /></div>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Holdings"
            subtitle={<span className={cx(age > 30 && 'text-amber-700 dark:text-amber-400')}>Prices as of {formatDate(acc.holdingsDate)}{age > 30 ? ` · ${age} days old` : ''}</span>}
            actions={<Button size="sm" variant="primary" icon={RefreshCw} onClick={() => setEditing(true)}>Update prices & holdings</Button>}
          />
          <HoldingsTable summary={summary} balance={balance} />
        </Card>
      </div>
      {editing && <HoldingsModal account={acc} balance={balance} onClose={() => setEditing(false)} />}
    </>
  );
}

export function AccountDetail({ id, onEdit, onUpdate }) {
  const { data } = useStore();
  const { fmt, navigate } = useApp();
  const acc = data.accounts.find((a) => a.id === id);
  const back = (
    <button type="button" onClick={() => navigate('accounts')} className="mb-4 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
      <ArrowLeft size={16} /> All accounts
    </button>
  );
  if (!acc) return <>{back}<Card><EmptyState icon={Wallet} title="Account not found">It may have been deleted.</EmptyState></Card></>;
  const info = accountBalance(acc, data.transactions);
  const liability = isLiability(acc);
  const type = accountType(acc.type);
  const util = acc.limit ? (info.balance / acc.limit) * 100 : null;
  return (
    <>
      {back}
      <Card className="relative overflow-hidden p-5 sm:p-6">
        <div className="relative flex flex-wrap items-center gap-4">
          <BankAvatar name={acc.institution || acc.name} size={52} />
          <div className="min-w-0 flex-1">
            <div className="text-sm text-slate-500 dark:text-slate-400">{acc.institution || 'No institution'}</div>
            <h1 className="font-display text-[34px] leading-tight text-slate-900 dark:text-white">{acc.name}</h1>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge>{acc.type === 'loan' ? LOAN_KINDS.find((k) => k.id === acc.loanKind)?.label || type.label : type.label}</Badge>
              {acc.registered && <Badge tone="violet">{acc.registered}</Badge>}
              {acc.archived && <Badge tone="amber">Archived</Badge>}
              {acc.trackTransactions === false && <Badge tone="slate">Updated manually</Badge>}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{liability ? 'Amount owed' : 'Balance'}</div>
            <div className={cx('font-display text-[40px] leading-none', liability && info.balance > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{fmt(info.balance)}</div>
            <div className="text-xs text-slate-500">{acc.balanceDate ? `Updated ${formatDate(acc.balanceDate)}` : 'Balance not set yet'}{info.count > 0 ? ` · ${info.count} transactions since` : ''}</div>
          </div>
        </div>
        {util != null && (
          <div className="relative mt-4 max-w-md text-xs text-slate-500 tabular-nums">
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]"><div className={cx('h-full rounded-full', util >= 75 ? 'bg-[#d03b3b]' : util >= 30 ? 'bg-[#fab219]' : 'bg-[#0ca30c]')} style={{ width: `${Math.min(100, util)}%` }} /></div>
            <div className="mt-1">{util.toFixed(0)}% of {fmt(acc.limit, { decimals: 0 })} limit used · {fmt(Math.max(0, acc.limit - info.balance), { decimals: 0 })} available</div>
          </div>
        )}
        <div className="relative mt-5 flex flex-wrap gap-2">
          <Button icon={RefreshCw} onClick={() => onUpdate(acc)}>Update balance</Button>
          <Button icon={Pencil} variant="ghost" onClick={() => onEdit(acc)}>Edit account</Button>
          <Button icon={History} variant="ghost" onClick={() => navigate('transactions', { account: acc.id })}>Transactions</Button>
        </div>
      </Card>
      {acc.type === 'investment' && <InvestmentSection acc={acc} balance={info.balance} />}
      <div className="mt-4"><RecentForAccount acc={acc} /></div>
    </>
  );
}

// ---------- Portfolio (all investment accounts) ----------

export function PortfolioView() {
  const { data } = useStore();
  const { fmt, fmt0, navigate, accName } = useApp();
  const color = useClassColor();
  const p = useMemo(() => portfolioSummary(data.accounts, data.transactions), [data.accounts, data.transactions]);
  const holdingCount = p.topHoldings.length;
  const back = (
    <button type="button" onClick={() => navigate('accounts')} className="mb-4 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
      <ArrowLeft size={16} /> All accounts
    </button>
  );
  if (!p.rows.length) {
    return <>{back}<Card><EmptyState icon={PieIcon} title="No investment accounts yet">Add a TFSA, RRSP, FHSA or brokerage account on the Accounts page, then add its holdings.</EmptyState></Card></>;
  }
  const covered = p.total - p.untracked;
  return (
    <>
      {back}
      <div className="mb-6">
        <div className="mb-1 text-[13px] text-slate-500 dark:text-slate-400">Investments</div>
        <h1 className="font-display text-[38px] leading-[1.05] text-slate-900 dark:text-white">Portfolio</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Everything you're invested in, across all your investment accounts.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total invested" value={fmt0(p.total)} icon={Layers} tone="blue">{p.rows.length} account{p.rows.length === 1 ? '' : 's'}</StatCard>
        <StatCard label="Total gain" value={p.gain == null ? '—' : fmt(p.gain, { decimals: 0, sign: true })} icon={p.gain != null && p.gain < 0 ? TrendingDown : TrendingUp}
          tone={p.gain == null ? 'slate' : p.gain >= 0 ? 'green' : 'red'} valueClass={p.gain == null ? '' : p.gain >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
          {p.gain == null ? 'Add book cost to holdings to see gains' : `${p.gain >= 0 ? '+' : '−'}${Math.abs((p.gain / p.costBasis) * 100).toFixed(1)}% on ${fmt0(p.costBasis)} book cost`}
        </StatCard>
        <StatCard label="Holdings" value={holdingCount} icon={PieIcon} tone="violet">{p.topHoldings[0] ? `Largest: ${p.topHoldings[0].symbol || p.topHoldings[0].name}` : 'None entered yet'}</StatCard>
        <StatCard label="Biggest asset class" value={p.allocation[0] ? `${p.allocation[0].pct.toFixed(0)}%` : '—'} icon={Coins} tone="orange">{p.allocation[0]?.label || 'Add holdings to see this'}</StatCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Asset allocation" subtitle={p.untracked > 0.5 ? `${fmt0(covered)} with holdings entered` : 'All investment accounts combined'} />
          <div className="px-5 pb-5">
            {p.allocation.length ? (
              <>
                <AllocationDonut allocation={p.allocation} total={covered} label="Invested" />
                <div className="mt-4"><AllocationLegend allocation={p.allocation} /></div>
              </>
            ) : <EmptyState icon={PieIcon} title="No holdings entered">Open an account below and add what it holds.</EmptyState>}
            {p.untracked > 0.5 && p.allocation.length > 0 && (
              <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-white/[0.03] dark:text-slate-400">{fmt0(p.untracked)} is in accounts without holdings entered, so it isn't broken down here.</p>
            )}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="By account" subtitle="Click an account to see or edit its holdings" />
          <ul className="divide-y divide-slate-100 px-2 pb-2 dark:divide-white/[0.06]">
            {[...p.rows].sort((a, b) => b.balance - a.balance).map((r) => {
              const alloc = allocationByClass(accountAllocationItems(r));
              return (
                <li key={r.acc.id}>
                  <button type="button" onClick={() => navigate('accounts', { id: r.acc.id })} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    <BankAvatar name={r.acc.institution || r.acc.name} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-900 dark:text-white">{r.acc.name}</span>
                        {r.acc.registered && <Badge tone="violet">{r.acc.registered}</Badge>}
                        <span className="text-xs text-slate-500">{r.acc.institution}</span>
                      </div>
                      {alloc.length ? <AllocationBar allocation={alloc} className="mt-2 max-w-sm" height={6} />
                        : <div className="mt-1 text-xs text-blue-600 dark:text-blue-400">No holdings entered — add them →</div>}
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-slate-900 tabular-nums dark:text-white">{fmt0(r.balance)}</div>
                      <div className="text-xs text-slate-500 tabular-nums">{p.total > 0 ? `${((r.balance / p.total) * 100).toFixed(1)}%` : ''}</div>
                    </div>
                    <ChevronRight size={16} className="text-slate-400" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {p.topHoldings.length > 0 && (
        <Card className="mt-4">
          <CardHeader title="Everything you own" subtitle="Same ticker in different accounts is combined" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm tabular-nums">
              <thead className="border-y border-slate-100 text-left text-xs text-slate-500 dark:border-white/[0.06]">
                <tr><th className="px-5 py-2 font-medium">Holding</th><th className="px-3 py-2 font-medium">Held in</th><th className="px-3 py-2 text-right font-medium">Value</th><th className="w-44 px-5 py-2 font-medium">Share of portfolio</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {p.topHoldings.map((h) => {
                  const w = covered > 0 ? (h.value / covered) * 100 : 0;
                  return (
                    <tr key={h.key}>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: color(h.assetClass) }} />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white">{h.symbol || h.name}</div>
                            <div className="max-w-[260px] truncate text-xs text-slate-500">{h.symbol && h.name ? `${h.name} · ` : ''}{assetClass(h.assetClass).label}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">{h.accounts.map((id) => accName(id)).join(', ')}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-white">{fmt(h.value)}</td>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-white/[0.06]"><div className="h-full rounded-full" style={{ width: `${Math.min(100, w)}%`, background: color(h.assetClass) }} /></div>
                          <span className="w-11 text-right text-xs text-slate-500">{w.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
