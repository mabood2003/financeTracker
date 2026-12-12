import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import {
  AlertTriangle, Car, CheckCircle2, Gift, GraduationCap, Heart, Home, Landmark, Laptop, Pencil, PiggyBank, Plane, Plus, Shield, Target, Trash2, TrendingUp, XOctagon,
} from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { ASSET_FIELDS, LIABILITY_FIELDS, PALETTE, REGISTERED_DEFAULT_ROOM, REGISTERED_TYPES, themedColor } from '../lib/defaults.js';
import { addDays, addMonths, formatDate, todayISO } from '../lib/dates.js';
import { accountsToSnapshot, goalProjection, pctChange, registeredContributions, snapshotTotals, sortedSnapshots } from '../lib/finance.js';
import { round2 } from '../lib/format.js';
import { Badge, Button, Card, CardHeader, ConfirmDialog, DeltaBadge, EmptyState, Field, IconButton, Input, Modal, PageHeader, ProgressBar, Segmented, Select, Toggle, cx, useToast } from '../components/ui.jsx';
import { LegendItem, TooltipBox, axisProps } from '../components/charts.jsx';
import AccountSelect, { defaultAccountId } from '../components/AccountSelect.jsx';
import NetWorthGoalSection from './NetWorthGoal.jsx';

const GOAL_ICONS = { shield: Shield, plane: Plane, home: Home, laptop: Laptop, car: Car, school: GraduationCap, gift: Gift, heart: Heart, piggy: PiggyBank };

// ---------- Goals ----------

function GoalModal({ goal, onClose }) {
  const { actions } = useStore();
  const toast = useToast();
  const isNew = !goal?.id;
  const [f, setF] = useState(() => ({ name: '', target: '', saved: '', targetDate: addMonths(todayISO(), 12), color: PALETTE[0].light, icon: 'piggy', ...goal }));
  const [errors, setErrors] = useState({});
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    const target = parseFloat(String(f.target).replace(/[$,]/g, ''));
    const saved = parseFloat(String(f.saved || 0).replace(/[$,]/g, '')) || 0;
    const e = {};
    if (!f.name.trim()) e.name = 'Required';
    if (!isFinite(target) || target <= 0) e.target = 'Enter a target';
    setErrors(e);
    if (Object.keys(e).length) return;
    actions.saveGoal({ ...f, name: f.name.trim(), target, saved });
    toast(isNew ? `Goal “${f.name.trim()}” created` : 'Goal saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'New savings goal' : `Edit ${goal.name}`} size="md"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save goal</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Goal name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Emergency Fund" /></Field>
        <Field label="Target amount" error={errors.target}><Input inputMode="decimal" className="tnum" value={f.target} onChange={(e) => set('target', e.target.value)} placeholder="10,000" /></Field>
        <Field label="Already saved"><Input inputMode="decimal" className="tnum" value={f.saved} onChange={(e) => set('saved', e.target.value)} placeholder="0" /></Field>
        <Field label="Target date" className="sm:col-span-2"><Input type="date" value={f.targetDate || ''} onChange={(e) => set('targetDate', e.target.value)} /></Field>
        <Field label="Icon" className="sm:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(GOAL_ICONS).map(([k, I]) => (
              <button key={k} type="button" aria-label={k} onClick={() => set('icon', k)} className={cx('flex h-9 w-9 items-center justify-center rounded-lg border transition-colors', f.icon === k ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800')}>
                <I size={16} />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Color" className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {PALETTE.slice(0, 10).map((p) => (
              <button key={p.light} type="button" aria-label={p.name} onClick={() => set('color', p.light)} style={{ background: p.light }}
                className={cx('h-7 w-7 rounded-full ring-offset-2 dark:ring-offset-slate-900', f.color === p.light && 'ring-2 ring-slate-900 dark:ring-white')} />
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

function ContributeModal({ goal, onClose }) {
  const { data, actions } = useStore();
  const { fmt } = useApp();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [withdraw, setWithdraw] = useState(false);
  const [record, setRecord] = useState(true);
  const [from, setFrom] = useState(() => defaultAccountId(data.accounts, ['chequing']));
  const [to, setTo] = useState(() => defaultAccountId(data.accounts, ['savings', 'investment'], defaultAccountId(data.accounts, ['chequing'])));
  const save = () => {
    const n = parseFloat(String(amount).replace(/[$,]/g, ''));
    if (!isFinite(n) || n <= 0) return;
    const signed = withdraw ? -n : n;
    actions.contributeToGoal(goal.id, signed, { date, recordTransfer: record && from !== to, fromAccount: withdraw ? to : from, toAccount: withdraw ? from : to });
    toast(`${withdraw ? 'Withdrew' : 'Added'} ${fmt(n)} ${withdraw ? 'from' : 'to'} ${goal.name}`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Update ${goal.name}`} subtitle={`${fmt(goal.saved)} saved of ${fmt(goal.target)}`} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{withdraw ? 'Withdraw' : 'Add money'}</Button></>}>
      <div className="space-y-3" onKeyDown={(e) => e.key === 'Enter' && save()}>
        <Segmented value={withdraw ? 'w' : 'd'} onChange={(v) => setWithdraw(v === 'w')} options={[{ value: 'd', label: 'Deposit' }, { value: 'w', label: 'Withdraw' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount"><Input inputMode="decimal" className="tnum" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
          <Toggle checked={record} onChange={setRecord} label="Also record a transfer" description="Adds a neutral transfer to Transaction History." />
          {record && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Field label={withdraw ? 'Back to' : 'From'}><AccountSelect value={from} onChange={setFrom} /></Field>
              <Field label={withdraw ? 'Out of' : 'Into'}><AccountSelect value={to} onChange={setTo} exclude={from} /></Field>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function GoalCard({ goal, onEdit, onDelete, onContribute }) {
  const { fmt, fmt0, isDark } = useApp();
  const p = goalProjection(goal);
  const color = themedColor(goal.color, isDark);
  const Icon = GOAL_ICONS[goal.icon] || PiggyBank;
  const pace = {
    done: <Badge tone="green"><CheckCircle2 size={12} /> Goal reached</Badge>,
    on: <Badge tone="green"><CheckCircle2 size={12} /> On track</Badge>,
    behind: <Badge tone="amber"><AlertTriangle size={12} /> Behind pace</Badge>,
    late: <Badge tone="red"><XOctagon size={12} /> Past target date</Badge>,
    none: null,
  }[p.pace];
  const R = 30, C = 2 * Math.PI * R;
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${color}22`, color }}><Icon size={20} /></div>
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-semibold break-words text-slate-900 dark:text-white">{goal.name}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{goal.targetDate ? `Target ${formatDate(goal.targetDate, { month: 'short', year: 'numeric' })}` : 'No target date'}</p>
        </div>
        <div className="-mt-1 -mr-2 flex">
          <IconButton icon={Pencil} label="Edit goal" size={14} onClick={onEdit} />
          <IconButton icon={Trash2} label="Delete goal" size={14} tone="danger" onClick={onDelete} />
        </div>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <svg width="76" height="76" viewBox="0 0 76 76" className="shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="38" cy="38" r={R} fill="none" strokeWidth="7" className="stroke-slate-100 dark:stroke-slate-800" />
          <circle cx="38" cy="38" r={R} fill="none" strokeWidth="7" stroke={color} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - p.pct / 100)} style={{ transition: 'stroke-dashoffset .6s' }} />
          <text x="38" y="38" textAnchor="middle" dominantBaseline="central" transform="rotate(90 38 38)" className="fill-slate-900 text-[13px] font-semibold dark:fill-white">{p.pct.toFixed(0)}%</text>
        </svg>
        <div className="min-w-0">
          <div className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">{fmt0(p.saved)}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400">of {fmt0(p.target)} · {fmt0(p.remaining)} to go</div>
          <div className="mt-1.5">{pace}</div>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">Needed per month</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">{p.done ? '—' : p.required == null ? 'Set a date' : fmt(p.required, { decimals: 0 })}</dd>
        </div>
        <div>
          <dt className="text-slate-500 dark:text-slate-400">{p.done ? 'Status' : p.avgMonthly ? 'Your recent pace' : 'Time left'}</dt>
          <dd className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
            {p.done ? 'Complete' : p.avgMonthly ? `${fmt(p.avgMonthly, { decimals: 0 })}/mo` : p.monthsLeft == null ? '—' : p.monthsLeft < 1 ? `${Math.max(0, Math.round(p.monthsLeft * 30))} days` : `${p.monthsLeft.toFixed(0)} months`}
          </dd>
        </div>
      </dl>
      <Button className="mt-4 w-full" icon={Plus} onClick={onContribute}>Add money</Button>
    </Card>
  );
}

// ---------- Net worth ----------

function SnapshotModal({ snapshot, latest, onClose }) {
  const { data, actions } = useStore();
  const { fmt } = useApp();
  const toast = useToast();
  const isNew = !snapshot?.id;
  const hasAccountBalances = data.accounts.some((a) => !a.archived && a.balanceDate);
  // New snapshots start from your account balances when you have them, else from the last snapshot.
  const [f, setF] = useState(() => snapshot || (hasAccountBalances
    ? { date: todayISO(), ...accountsToSnapshot(data.accounts, data.transactions) }
    : { date: todayISO(), assets: { ...(latest?.assets || {}) }, liabilities: { ...(latest?.liabilities || {}) } }));
  const fillFromAccounts = () => {
    const snap = accountsToSnapshot(data.accounts, data.transactions);
    // Keep manual-only fields (e.g. property) if no account covers them.
    const merge = (cur, next) => Object.fromEntries(Object.keys({ ...cur, ...next }).map((k) => [k, next[k] ? next[k] : cur[k] ?? 0]));
    setF((x) => ({ ...x, assets: merge(x.assets, snap.assets), liabilities: merge(x.liabilities, snap.liabilities) }));
  };
  const setVal = (group, key, v) => setF((x) => ({ ...x, [group]: { ...x[group], [key]: v } }));
  const totals = snapshotTotals({
    assets: Object.fromEntries(Object.entries(f.assets).map(([k, v]) => [k, parseFloat(v) || 0])),
    liabilities: Object.fromEntries(Object.entries(f.liabilities).map(([k, v]) => [k, parseFloat(v) || 0])),
  });
  const save = () => {
    const clean = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round2(parseFloat(String(v).replace(/[$,]/g, '')) || 0)]));
    actions.saveSnapshot({ ...f, assets: clean(f.assets), liabilities: clean(f.liabilities) });
    toast(isNew && data.netWorth.some((s) => s.date === f.date) ? `Updated the existing snapshot for ${formatDate(f.date)}` : `Net worth snapshot saved: ${fmt(totals.net)}`);
    onClose();
  };
  const group = (title, fields, key) => (
    <div>
      <h4 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        {fields.map((fl) => (
          <Field key={fl.key} label={fl.label}>
            <Input inputMode="decimal" className="tnum" placeholder="0" value={f[key][fl.key] ?? ''} onChange={(e) => setVal(key, fl.key, e.target.value)} />
          </Field>
        ))}
      </div>
    </div>
  );
  return (
    <Modal open onClose={onClose} size="lg" title={isNew ? 'New net worth snapshot' : 'Edit snapshot'} subtitle={isNew ? (hasAccountBalances ? 'Prefilled from your account balances — adjust anything that differs.' : latest ? 'Prefilled from your latest snapshot — update what changed.' : 'Record balances as of a date.') : 'Record balances as of a date.'}
      footer={<>
        <div className="mr-auto text-sm tabular-nums">Net worth: <span className={cx('font-semibold', totals.net < 0 ? 'text-red-600' : 'text-slate-900 dark:text-white')}>{fmt(totals.net)}</span></div>
        <Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save snapshot</Button>
      </>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="As of date" className="max-w-[200px]"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          {hasAccountBalances && <Button size="sm" icon={Landmark} onClick={fillFromAccounts}>Fill from my accounts</Button>}
        </div>
        {group(`Assets · ${fmt(totals.totalAssets)}`, ASSET_FIELDS, 'assets')}
        {group(`Liabilities · ${fmt(totals.totalLiabilities)}`, LIABILITY_FIELDS, 'liabilities')}
      </div>
    </Modal>
  );
}

function NetWorthSection() {
  const { data, actions } = useStore();
  const { chart, fmt, fmt0, fmtC } = useApp();
  const toast = useToast();
  const [modal, setModal] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [range, setRange] = useState('all');
  const snaps = useMemo(() => sortedSnapshots(data.netWorth).map((s) => ({ ...s, ...snapshotTotals(s) })), [data.netWorth]);
  const latest = snaps[snaps.length - 1];
  const prev = snaps[snaps.length - 2];
  const yearAgo = latest ? [...snaps].reverse().find((s) => s.date <= addDays(latest.date, -330)) : null;
  const shown = range === '1y' && latest ? snaps.filter((s) => s.date >= addDays(latest.date, -366)) : snaps;

  const NWTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    return <TooltipBox title={formatDate(p.date)} rows={[
      { label: 'Assets', value: fmt(p.totalAssets), color: chart.income },
      { label: 'Liabilities', value: fmt(p.totalLiabilities), color: chart.expense },
      { label: 'Net worth', value: fmt(p.net), color: chart.net, strong: true },
    ]} />;
  };

  const breakdown = latest ? [
    ...ASSET_FIELDS.map((f) => ({ ...f, v: latest.assets[f.key] || 0, kind: 'asset' })),
    ...LIABILITY_FIELDS.map((f) => ({ ...f, v: latest.liabilities[f.key] || 0, kind: 'liability' })),
  ].filter((x) => x.v > 0) : [];
  const maxV = Math.max(1, ...breakdown.map((b) => b.v));

  return (
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Net worth</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Assets minus liabilities, recorded as periodic snapshots.</p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => setModal({ latest })}>Add snapshot</Button>
      </div>
      {!snaps.length ? (
        <Card><EmptyState icon={Landmark} title="No snapshots yet" action={<Button size="sm" icon={Plus} onClick={() => setModal({})}>Record your first snapshot</Button>}>
          Enter your account balances and debts once a month to chart your net worth over time.
        </EmptyState></Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-5">
              <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Latest snapshot</div>
              <div className="mt-2 text-[28px] leading-none font-semibold tracking-tight text-slate-900 dark:text-white">{fmt0(latest.net)}</div>
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                <DeltaBadge value={prev ? pctChange(latest.net, prev.net) : null} />{prev ? `${fmt(latest.net - prev.net, { decimals: 0, sign: true })} since ${formatDate(prev.date, { month: 'short', day: 'numeric' })}` : `as of ${formatDate(latest.date)}`}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Total assets</div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{fmt0(latest.totalAssets)}</div>
              <div className="mt-2 text-xs text-slate-500">Liabilities {fmt0(latest.totalLiabilities)} · debt ratio {latest.totalAssets ? ((latest.totalLiabilities / latest.totalAssets) * 100).toFixed(0) : 0}%</div>
            </Card>
            <Card className="p-5">
              <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">12-month change</div>
              <div className={cx('mt-2 text-2xl font-semibold tracking-tight', yearAgo && latest.net < yearAgo.net ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{yearAgo ? fmt(latest.net - yearAgo.net, { decimals: 0, sign: true }) : '—'}</div>
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">{yearAgo ? <><DeltaBadge value={pctChange(latest.net, yearAgo.net)} /> vs {formatDate(yearAgo.date, { month: 'short', year: 'numeric' })}</> : 'Needs a snapshot from ~1 year ago'}</div>
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Net worth over time" actions={<Segmented size="sm" value={range} onChange={setRange} options={[{ value: '1y', label: '1Y' }, { value: 'all', label: 'All' }]} />} />
              <div className="px-3 pb-4">
                <div className="flex flex-wrap gap-4 px-2 pb-2">
                  <LegendItem color={chart.net} label="Net worth" line />
                  <LegendItem color={chart.income} label="Assets" line />
                  <LegendItem color={chart.expense} label="Liabilities" line />
                </div>
                <div className="h-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={shown} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                      <CartesianGrid vertical={false} stroke={chart.grid} />
                      <XAxis dataKey="date" tickFormatter={(d) => formatDate(d, { month: 'short', year: '2-digit' })} {...axisProps(chart)} minTickGap={24} />
                      <YAxis tickFormatter={fmtC} {...axisProps(chart)} axisLine={false} width={60} />
                      <ReferenceLine y={0} stroke={chart.axis} />
                      <Tooltip content={<NWTooltip />} cursor={{ stroke: chart.axis }} />
                      <Line dataKey="totalAssets" stroke={chart.income} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: chart.surface, strokeWidth: 2 }} type="monotone" />
                      <Line dataKey="totalLiabilities" stroke={chart.expense} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: chart.surface, strokeWidth: 2 }} type="monotone" />
                      <Line dataKey="net" stroke={chart.net} strokeWidth={2.5} dot={shown.length <= 24 ? { r: 3.5, fill: chart.net, stroke: chart.surface, strokeWidth: 2 } : false} activeDot={{ r: 5, stroke: chart.surface, strokeWidth: 2 }} type="monotone" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Card>
            <Card>
              <CardHeader title="Latest breakdown" subtitle={formatDate(latest.date)} />
              <ul className="space-y-2.5 px-5 pb-5">
                {breakdown.sort((a, b) => (a.kind === b.kind ? b.v - a.v : a.kind === 'asset' ? -1 : 1)).map((b) => (
                  <li key={b.key}>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{b.label}</span>
                      <span className={cx('font-medium tabular-nums', b.kind === 'liability' ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{b.kind === 'liability' ? '−' : ''}{fmt0(b.v)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full" style={{ width: `${(b.v / maxV) * 100}%`, background: b.kind === 'asset' ? chart.income : chart.expense }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader title="Snapshot history" subtitle={`${snaps.length} snapshots`} />
            <div className="max-h-[320px] overflow-auto">
              <table className="w-full min-w-[560px] text-sm tabular-nums">
                <thead className="sticky top-0 border-y border-slate-100 bg-white text-left text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <tr><th className="px-5 py-2 font-medium">Date</th><th className="px-3 py-2 text-right font-medium">Assets</th><th className="px-3 py-2 text-right font-medium">Liabilities</th><th className="px-3 py-2 text-right font-medium">Net worth</th><th className="px-3 py-2 text-right font-medium">Change</th><th className="px-3 py-2" /></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {[...snaps].reverse().map((s, i, arr) => {
                    const before = arr[i + 1];
                    return (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-2 text-slate-700 dark:text-slate-300">{formatDate(s.date)}</td>
                        <td className="px-3 py-2 text-right">{fmt0(s.totalAssets)}</td>
                        <td className="px-3 py-2 text-right text-slate-500">{fmt0(s.totalLiabilities)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white">{fmt0(s.net)}</td>
                        <td className={cx('px-3 py-2 text-right', before && s.net - before.net < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400')}>{before ? fmt(s.net - before.net, { decimals: 0, sign: true }) : '—'}</td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end">
                            <IconButton icon={Pencil} label="Edit snapshot" size={14} onClick={() => setModal({ snapshot: s })} />
                            <IconButton icon={Trash2} label="Delete snapshot" size={14} tone="danger" onClick={() => setDeleting(s)} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
      {modal && <SnapshotModal snapshot={modal.snapshot && data.netWorth.find((s) => s.id === modal.snapshot.id)} latest={modal.latest} onClose={() => setModal(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} title="Delete snapshot?" confirmLabel="Delete"
        onConfirm={() => { actions.deleteSnapshot(deleting.id); toast('Snapshot deleted'); }}>
        <p>Remove the snapshot from {deleting && formatDate(deleting.date)}?</p>
      </ConfirmDialog>
    </section>
  );
}

// ---------- Registered accounts ----------

const ROOM_NOTES = {
  TFSA: 'Unused room carries forward. Withdrawals are re-added the following Jan 1. Over-contributions are taxed 1% per month.',
  RRSP: 'Your limit is on your Notice of Assessment. Contributions up to 60 days into the next year can count for this tax year. $2,000 over-contribution buffer.',
  FHSA: '$8,000/year, $40,000 lifetime. Up to $8,000 of unused room carries forward one year.',
};

function RoomInput({ value, onCommit }) {
  const [v, setV] = useState(String(value));
  return (
    <input
      inputMode="decimal"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { const n = parseFloat(v.replace(/[$,]/g, '')) || 0; setV(String(n)); if (n !== value) onCommit(n); }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="h-7 w-24 rounded-md border border-slate-200 bg-transparent px-2 text-right text-sm tabular-nums focus:border-blue-500 focus:outline-none dark:border-slate-700"
      aria-label="Contribution room"
    />
  );
}

function RegisteredSection() {
  const { data, actions } = useStore();
  const { fmt, openAddTx } = useApp();
  const thisYear = todayISO().slice(0, 4);
  const [year, setYear] = useState(thisYear);
  const years = useMemo(() => [...new Set([thisYear, ...data.transactions.filter((t) => t.registered).map((t) => t.date.slice(0, 4)), ...Object.keys(data.settings.registeredRoom || {})])].sort().reverse(), [data.transactions, data.settings.registeredRoom, thisYear]);
  const contribs = useMemo(() => registeredContributions(data.transactions, year), [data.transactions, year]);
  const roomFor = (t) => data.settings.registeredRoom?.[year]?.[t] ?? REGISTERED_DEFAULT_ROOM[t];

  return (
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">TFSA / RRSP / FHSA room</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Contributions are counted from transfers marked as registered. Enter your room from CRA My Account.</p>
        </div>
        <Select className="w-auto" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Tax year">
          {years.map((y) => <option key={y}>{y}</option>)}
        </Select>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {REGISTERED_TYPES.map((t) => {
          const room = roomFor(t);
          const list = contribs[t];
          const used = list.reduce((s, x) => s + x.amount, 0);
          const left = room - used;
          const pct = room > 0 ? (used / room) * 100 : used > 0 ? 100 : 0;
          const status = pct > 100 ? 'over' : pct >= 90 ? 'warn' : 'ok';
          return (
            <Card key={t} className="flex flex-col p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-slate-900 dark:text-white">{t}</span>
                  {status === 'over' && <Badge tone="red"><XOctagon size={11} /> Over-contributed</Badge>}
                  {status === 'warn' && <Badge tone="amber"><AlertTriangle size={11} /> Almost full</Badge>}
                </div>
                <label className="flex items-center gap-1.5 text-xs text-slate-500">Room <RoomInput key={year + t + room} value={room} onCommit={(n) => actions.setRegisteredRoom(year, t, n)} /></label>
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{fmt(used, { decimals: 0 })}</span>
                <span className={cx('text-sm font-medium tabular-nums', left < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-600 dark:text-slate-300')}>{left < 0 ? `${fmt(-left, { decimals: 0 })} over` : `${fmt(left, { decimals: 0 })} left`}</span>
              </div>
              <ProgressBar pct={pct} status={status} className="mt-2" />
              <p className="mt-1 text-xs text-slate-500">{list.length} contribution{list.length === 1 ? '' : 's'} in {year}</p>
              <p className="mt-3 flex-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{ROOM_NOTES[t]}</p>
              <Button size="sm" className="mt-3" icon={Plus} onClick={() => { const dest = data.accounts.find((a) => !a.archived && a.registered === t)?.id || defaultAccountId(data.accounts, ['investment']); openAddTx({ type: 'transfer', account: defaultAccountId(data.accounts, ['chequing'], dest), toAccount: dest, registered: t, description: `${t} contribution` }); }}>Log {t} contribution</Button>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

export default function Goals() {
  const { data, actions } = useStore();
  const { fmt0 } = useApp();
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const [contributing, setContributing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const totals = data.goals.reduce((a, g) => ({ saved: a.saved + (g.saved || 0), target: a.target + (g.target || 0) }), { saved: 0, target: 0 });
  const monthlyNeed = data.goals.reduce((s, g) => s + (goalProjection(g).required || 0), 0);

  return (
    <>
      <PageHeader title="Goals & Net Worth" eyebrow="Planning" subtitle="Your big-picture net worth target, savings goals, and how you're tracking." />
      <NetWorthGoalSection />

      <div className="mt-8 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Savings goals</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {data.goals.length ? `${fmt0(totals.saved)} saved toward ${fmt0(totals.target)} across ${data.goals.length} goals · ${fmt0(monthlyNeed)}/month needed to stay on schedule` : 'Emergency fund, trips, a down payment — set money aside for specific things.'}
          </p>
        </div>
        <Button variant="primary" icon={Target} onClick={() => setEditing({})}>New goal</Button>
      </div>
      {!data.goals.length ? (
        <Card><EmptyState icon={PiggyBank} title="No savings goals yet" action={<Button size="sm" icon={Plus} onClick={() => setEditing({})}>Create a goal</Button>}>
          Emergency fund, vacation, down payment — set a target and date and we'll calculate the monthly contribution you need.
        </EmptyState></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.goals.map((g) => (
            <GoalCard key={g.id} goal={g} onEdit={() => setEditing(g)} onDelete={() => setDeleting(g)} onContribute={() => setContributing(g)} />
          ))}
        </div>
      )}

      <NetWorthSection />
      <RegisteredSection />

      {editing && <GoalModal goal={editing.id ? editing : undefined} onClose={() => setEditing(null)} />}
      {contributing && <ContributeModal goal={contributing} onClose={() => setContributing(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} title={`Delete ${deleting?.name}?`} confirmLabel="Delete goal"
        onConfirm={() => { actions.deleteGoal(deleting.id); toast('Goal deleted'); }}>
        <p>Transfers already recorded in Transactions are kept.</p>
      </ConfirmDialog>
    </>
  );
}
