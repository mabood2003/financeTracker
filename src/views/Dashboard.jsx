import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Sector, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import {
  ArrowDownRight, ArrowLeftRight, ArrowUpRight, ChevronRight, Flag, Info, BellRing, CalendarClock, Database, FileUp, Landmark, Lightbulb, PiggyBank, Plus, Receipt, TrendingDown, TrendingUp, Wallet, XOctagon,
} from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { addDays, currentMonth, formatDate, todayISO, formatMonth, formatMonthShort, monthRange, relativeDay, shiftMonth } from '../lib/dates.js';
import {
  accountsToSnapshot, budgetRows, cashFlowSeries, currentNetWorth, snapshotTotals, sortedSnapshots, monthComparison, pctChange, spendByCategory, spendMatrix, spendingInsights, upcomingOccurrences,
} from '../lib/finance.js';
import { Badge, Button, Card, CardHeader, ColorDot, DeltaBadge, EmptyState, IconChip, PageHeader, ProgressBar, STATUS, Segmented, cx, useToast } from '../components/ui.jsx';
import { GOAL_STATUS, useNetWorthGoal } from './NetWorthGoal.jsx';
import { RestoreOptions } from '../components/AutoSave.jsx';
import { LegendItem, MonthPicker, TooltipBox, axisProps } from '../components/charts.jsx';

/** The month's numbers in one strip, divided by hairlines instead of separate boxes. */
function MonthStats({ items }) {
  const border = ['', 'border-l', 'border-t lg:border-t-0 lg:border-l', 'border-l border-t lg:border-t-0'];
  return (
    <Card className="mt-4 grid grid-cols-2 lg:grid-cols-4">
      {items.map((it, i) => (
        <div key={it.label} className={cx('min-w-0 border-slate-200 p-5 dark:border-white/[0.08]', border[i])}>
          <div className="text-[13px] text-slate-500 dark:text-slate-400">{it.label}</div>
          <div className={cx('mt-1.5 text-[26px] leading-tight font-medium tracking-tight tabular-nums', it.valueClass || 'text-slate-900 dark:text-white')}>{it.value}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">{it.delta}{it.sub}</div>
        </div>
      ))}
    </Card>
  );
}

/** Net worth leads the page: big figure, change, history chart, and the goal underneath. */
function NetWorthHero({ value, deltaAmt, deltaLabel, history, emptyAction }) {
  const { fmt, fmt0, fmtC, navigate, chart, isDark } = useApp();
  const g = useNetWorthGoal();
  const [range, setRange] = useState('1y');
  const shown = useMemo(() => {
    if (range === 'all' || history.length < 2) return history;
    const from = addDays(history[history.length - 1].date, -366);
    return history.filter((h) => h.date >= from);
  }, [history, range]);
  const base = deltaAmt != null && value != null ? value - deltaAmt : null;
  const pct = base ? (deltaAmt / Math.abs(base)) * 100 : null;
  const up = deltaAmt == null || deltaAmt >= 0;
  const rangeUp = shown.length < 2 || shown[shown.length - 1].net >= shown[0].net;
  const line = rangeUp ? chart.net : isDark ? '#e66767' : '#d03b3b';
  const st = g.plan ? GOAL_STATUS[g.status] : null;
  const Tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    return <TooltipBox title={formatDate(p.date)} rows={[{ label: 'Net worth', value: fmt0(p.net), color: line, strong: true }]} />;
  };
  return (
    <Card className="p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13px] text-slate-500 dark:text-slate-400">Net worth</div>
          <div className="font-display mt-1 text-[52px] leading-none text-slate-900 sm:text-[60px] dark:text-white">{value != null ? fmt0(value) : '—'}</div>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {deltaAmt != null && (
              <span className={cx('font-medium tabular-nums', up ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400')}>
                {fmt(deltaAmt, { decimals: 0, sign: true })}{pct != null && ` (${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%)`}
              </span>
            )}
            {deltaLabel && <span className="text-slate-500 dark:text-slate-400">{deltaLabel}</span>}
            {emptyAction}
          </div>
        </div>
        {history.length > 2 && <Segmented size="sm" value={range} onChange={setRange} options={[{ value: '1y', label: '1Y' }, { value: 'all', label: 'All' }]} />}
      </div>

      {shown.length > 1 ? (
        <div className="-mx-2 mt-5 h-[190px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={shown} margin={{ top: 6, right: 8, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="nwFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={line} stopOpacity={0.14} />
                  <stop offset="100%" stopColor={line} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="date" tickFormatter={(d) => formatDate(d, { month: 'short', year: '2-digit' })} tick={{ fill: chart.muted, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={48} />
              <YAxis hide domain={[(min) => min - Math.abs(min) * 0.04, (max) => max + Math.abs(max) * 0.02]} />
              <Tooltip content={<Tip />} cursor={{ stroke: chart.axis }} />
              <Area dataKey="net" stroke={line} strokeWidth={2} fill="url(#nwFill)" type="monotone" isAnimationActive={false} activeDot={{ r: 4, fill: line, stroke: chart.surface, strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-6 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:bg-white/[0.04] dark:text-slate-400">
          Save a net worth snapshot once a month (Accounts → Save net worth snapshot) and your history will chart here.
        </p>
      )}

      <button type="button" onClick={() => navigate('goals')} className="group mt-5 flex w-full flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-4 text-left text-sm dark:border-white/[0.08]">
        {g.plan ? (
          <>
            <span className="text-slate-500 dark:text-slate-400">Goal</span>
            <span className="font-medium text-slate-900 dark:text-white">{fmtC(g.goal.target)} by {formatDate(g.goal.targetDate, { month: 'short', year: 'numeric' })}</span>
            <span className="h-1.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><span className="block h-full rounded-full bg-slate-900 dark:bg-slate-100" style={{ width: `${g.progress}%` }} /></span>
            <span className="text-slate-700 tabular-nums dark:text-slate-200">{g.progress.toFixed(0)}%</span>
            <span className={cx('flex items-center gap-1', { green: 'text-emerald-700 dark:text-emerald-400', amber: 'text-amber-700 dark:text-amber-400', red: 'text-red-600 dark:text-red-400', slate: 'text-slate-500' }[st.tone])}>{st.label}</span>
            <ChevronRight size={16} className="text-slate-400 transition-transform group-hover:translate-x-0.5" />
          </>
        ) : (
          <>
            <span className="text-slate-500 dark:text-slate-400">No net worth goal yet.</span>
            <span className="font-medium text-slate-900 underline underline-offset-4 dark:text-white">Set one</span>
          </>
        )}
      </button>
    </Card>
  );
}

function Welcome() {
  const { actions } = useStore();
  const { openAddTx, openCsvImport } = useApp();
  const toast = useToast();
  return (
    <Card className="mb-6 overflow-hidden">
      <div className="grid gap-6 p-6 md:grid-cols-[1.4fr_1fr] md:p-8">
        <div>
          <Badge tone="blue">Welcome</Badge>
          <h2 className="mt-3 text-xl font-semibold text-slate-900 dark:text-white">Your finances, in one private place.</h2>
          <p className="mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-300">
            Everything you enter is saved automatically on this device. Nothing is sent anywhere unless you turn on encrypted sync. Start by adding a transaction or importing a bank CSV,
            or load sample data to explore every chart right away.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" icon={Database} onClick={() => { actions.setSampleData(true); toast('Sample data loaded — remove it any time in Settings'); }}>Load sample data</Button>
            <Button icon={Plus} onClick={() => openAddTx()}>Add transaction</Button>
            <Button icon={FileUp} onClick={openCsvImport}>Import bank CSV</Button>
          </div>
          <RestoreOptions />
        </div>
        <ul className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          {[
            [Receipt, 'Track income, spending and transfers across accounts'],
            [PiggyBank, 'Set monthly budgets with optional rollover'],
            [CalendarClock, 'Never miss a bill — log payments in one click'],
            [Landmark, 'Watch your net worth and TFSA/RRSP/FHSA room'],
          ].map(([I, t]) => (
            <li key={t} className="flex items-start gap-3"><I size={18} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" /> {t}</li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function CashFlowCard({ transactions, month, onSelectMonth }) {
  const { chart, fmt, fmtC } = useApp();
  const [range, setRange] = useState(12);
  const [view, setView] = useState('chart');
  const series = useMemo(() => cashFlowSeries(transactions, currentMonth(), range), [transactions, range]);
  const hasData = series.some((s) => s.income || s.expense);
  const totals = series.reduce((a, s) => ({ income: a.income + s.income, expense: a.expense + s.expense }), { income: 0, expense: 0 });

  const CFTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    return (
      <TooltipBox
        title={p.month === currentMonth() ? `${formatMonth(p.month)} (month to date)` : formatMonth(p.month)}
        rows={[
          { label: 'Income', value: fmt(p.income), color: chart.income },
          { label: 'Expenses', value: fmt(p.expense), color: chart.expense },
          { label: 'Net savings', value: fmt(p.net, { sign: true }), color: chart.net, strong: true },
        ]}
        footer={p.income > 0 ? `Savings rate ${((p.net / p.income) * 100).toFixed(1)}% · click to view this month` : 'Click to view this month'}
      />
    );
  };

  return (
    <Card className="flex flex-col lg:col-span-2">
      <CardHeader
        title="Cash flow"
        subtitle={`Last ${range} months · ${fmtC(totals.income)} in, ${fmtC(totals.expense)} out`}
        actions={
          <>
            <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'chart', label: 'Chart' }, { value: 'table', label: 'Table' }]} />
            <Segmented size="sm" value={range} onChange={setRange} options={[{ value: 6, label: '6M' }, { value: 12, label: '12M' }]} />
          </>
        }
      />
      {!hasData ? (
        <EmptyState icon={TrendingUp} title="No cash flow yet">Add income and expenses to see monthly trends.</EmptyState>
      ) : view === 'table' ? (
        <div className="max-h-[300px] overflow-auto px-5 pb-4">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-white text-xs text-slate-500 dark:bg-slate-900">
              <tr><th className="py-2 text-left font-medium">Month</th><th className="py-2 text-right font-medium">Income</th><th className="py-2 text-right font-medium">Expenses</th><th className="py-2 text-right font-medium">Net</th><th className="py-2 text-right font-medium">Rate</th></tr>
            </thead>
            <tbody>
              {[...series].reverse().map((s) => (
                <tr key={s.month} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-1.5 text-slate-700 dark:text-slate-300">{formatMonth(s.month, 'short')}</td>
                  <td className="py-1.5 text-right">{fmt(s.income)}</td>
                  <td className="py-1.5 text-right">{fmt(s.expense)}</td>
                  <td className={cx('py-1.5 text-right font-medium', s.net < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{fmt(s.net, { sign: true })}</td>
                  <td className="py-1.5 text-right text-slate-500">{s.income ? `${((s.net / s.income) * 100).toFixed(0)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-1 flex-col px-3 pb-4">
          <div className="flex flex-wrap gap-4 px-2 pb-2">
            <LegendItem color={chart.income} label="Income" />
            <LegendItem color={chart.expense} label="Expenses" />
            <LegendItem color={chart.net} label="Net savings" line />
          </div>
          <div className="min-h-[280px] flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%" onClick={(e) => e?.activePayload && onSelectMonth(e.activePayload[0].payload.month)}>
                <CartesianGrid vertical={false} stroke={chart.grid} />
                <XAxis dataKey="month" tickFormatter={formatMonthShort} {...axisProps(chart)} interval={range > 6 ? 'preserveStartEnd' : 0} minTickGap={8} />
                <YAxis tickFormatter={fmtC} {...axisProps(chart)} axisLine={false} width={56} />
                <ReferenceLine y={0} stroke={chart.axis} />
                <Tooltip content={<CFTooltip />} cursor={{ fill: chart.grid, opacity: 0.5 }} />
                <Bar dataKey="income" fill={chart.income} radius={[4, 4, 0, 0]} maxBarSize={22} className="cursor-pointer">
                  {series.map((s) => <Cell key={s.month} fillOpacity={s.month === month ? 1 : 0.85} />)}
                </Bar>
                <Bar dataKey="expense" fill={chart.expense} radius={[4, 4, 0, 0]} maxBarSize={22} className="cursor-pointer">
                  {series.map((s) => <Cell key={s.month} fillOpacity={s.month === month ? 1 : 0.85} />)}
                </Bar>
                <Line dataKey="net" stroke={chart.net} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: chart.surface, fill: chart.net }} activeDot={{ r: 5, strokeWidth: 2, stroke: chart.surface }} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </Card>
  );
}

function SpendingDonut({ transactions, month }) {
  const { catColor, catName, chart, fmt, fmtC, navigate } = useApp();
  const [active, setActive] = useState(null);
  const slices = useMemo(() => {
    const entries = [...spendByCategory(transactions, month).entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const top = entries.slice(0, 6).map(([id, value]) => ({ id, name: catName(id), value }));
    const rest = entries.slice(6);
    if (rest.length) top.push({ id: '__other', name: `Other (${rest.length})`, value: rest.reduce((s, [, v]) => s + v, 0), ids: rest.map(([id]) => id) });
    return top;
  }, [transactions, month, catName]);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const shown = active != null ? slices[active] : null;

  const open = (s) => s.id !== '__other' && navigate('transactions', { category: s.id, month });

  const renderActive = (props) => <Sector {...props} outerRadius={props.outerRadius + 5} />;

  return (
    <Card>
      <CardHeader title="Spending breakdown" subtitle={`${formatMonth(month)} · click a category to see its transactions`} />
      {!slices.length ? (
        <EmptyState icon={Wallet} title="No expenses this month">Spending by category appears here.</EmptyState>
      ) : (
        <div className="px-5 pb-5">
          <div className="relative mx-auto h-[200px] max-w-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={64}
                  outerRadius={88}
                  paddingAngle={1}
                  stroke={chart.surface}
                  strokeWidth={2}
                  startAngle={90}
                  endAngle={-270}
                  activeIndex={active ?? undefined}
                  activeShape={renderActive}
                  onMouseEnter={(_, i) => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                  onClick={(s) => open(s.payload || s)}
                  isAnimationActive={false}
                  className="cursor-pointer"
                >
                  {slices.map((s) => <Cell key={s.id} fill={catColor(s.id)} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="max-w-[110px] truncate text-xs text-slate-500 dark:text-slate-400">{shown ? shown.name : 'Total spent'}</span>
              <span className="text-xl font-semibold text-slate-900 dark:text-white">{fmtC(shown ? shown.value : total)}</span>
              {shown && <span className="text-xs text-slate-500 tabular-nums">{((shown.value / total) * 100).toFixed(1)}%</span>}
            </div>
          </div>
          <ul className="mt-4 space-y-0.5">
            {slices.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  onClick={() => open(s)}
                  className={cx('flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors', active === i ? 'bg-slate-100 dark:bg-slate-800' : '', s.id === '__other' ? 'cursor-default' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60')}
                >
                  <ColorDot color={catColor(s.id)} />
                  <span className="min-w-0 flex-1 truncate text-left text-slate-700 dark:text-slate-300">{s.name}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{((s.value / total) * 100).toFixed(0)}%</span>
                  <span className="w-20 text-right font-medium text-slate-900 tabular-nums dark:text-white">{fmt(s.value, { decimals: 0 })}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function RecentActivity({ transactions }) {
  const { catColor, catName, accName, fmt, navigate } = useApp();
  const recent = useMemo(() => [...transactions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 5), [transactions]);
  return (
    <Card>
      <CardHeader title="Recent activity" actions={<Button size="sm" variant="ghost" onClick={() => navigate('transactions')}>View all</Button>} />
      {!recent.length ? (
        <EmptyState icon={Receipt} title="No transactions yet" />
      ) : (
        <ul className="divide-y divide-slate-100 px-2 pb-2 dark:divide-slate-800">
          {recent.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: t.type === 'transfer' ? undefined : `${catColor(t.categoryId)}1f` }}>
                {t.type === 'transfer' ? <ArrowLeftRight size={15} className="text-slate-500" /> : <ColorDot color={catColor(t.categoryId)} size={10} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{t.description}</div>
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {formatDate(t.date, { month: 'short', day: 'numeric' })} · {t.type === 'transfer' ? `${accName(t.account, { short: true })} → ${accName(t.toAccount, { short: true })}` : `${catName(t.categoryId)} · ${accName(t.account, { short: true })}`}
                </div>
              </div>
              <span className={cx('text-sm font-medium tabular-nums', t.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : t.type === 'transfer' ? 'text-slate-500' : 'text-slate-900 dark:text-white')}>
                {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : ''}{fmt(Math.abs(t.amount))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Alerts({ data, month }) {
  const { catColor, fmt, navigate } = useApp();
  const matrix = useMemo(() => spendMatrix(data.transactions), [data.transactions]);
  const budgetAlerts = budgetRows(data.categories, month, matrix).filter((r) => r.total > 0 && r.pct >= 80).sort((a, b) => b.pct - a.pct);
  const bills = upcomingOccurrences(data.recurring, 7).filter((o) => o.isNext);
  const overdue = bills.filter((o) => o.overdue);
  const soon = bills.filter((o) => !o.overdue).slice(0, 4);
  const empty = !budgetAlerts.length && !bills.length;
  return (
    <Card>
      <CardHeader title="Alerts" subtitle={`Budgets at 80%+ in ${formatMonth(month, 'monthOnly')} · bills due within 7 days`} />
      {empty ? (
        <EmptyState icon={BellRing} title="All clear">No categories near their budget and no bills due this week.</EmptyState>
      ) : (
        <ul className="space-y-1 px-3 pb-3">
          {budgetAlerts.map((r) => {
            const st = r.pct >= 100 ? STATUS.over : STATUS.warn;
            const Icon = st.icon;
            return (
              <li key={r.category.id}>
                <button type="button" onClick={() => navigate('budgets', { month })} className="w-full rounded-lg px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <div className="flex items-center gap-2 text-sm">
                    <Icon size={15} className={st.text} />
                    <ColorDot color={catColor(r.category.id)} size={8} />
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-slate-200">{r.category.name}</span>
                    <span className={cx('text-xs font-semibold tabular-nums', st.text)}>{r.pct.toFixed(0)}%</span>
                  </div>
                  <ProgressBar pct={r.pct} status={r.pct >= 100 ? 'over' : 'warn'} className="mt-1.5" height="h-1.5" />
                  <div className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {st.label} · {fmt(r.spent, { decimals: 0 })} of {fmt(r.total, { decimals: 0 })}{r.remaining < 0 ? ` · ${fmt(-r.remaining, { decimals: 0 })} over` : ` · ${fmt(r.remaining, { decimals: 0 })} left`}
                  </div>
                </button>
              </li>
            );
          })}
          {[...overdue, ...soon].map((o) => (
            <li key={o.bill.id + o.date}>
              <button type="button" onClick={() => navigate('recurring')} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                {o.overdue ? <XOctagon size={15} className={STATUS.over.text} /> : <CalendarClock size={15} className="text-blue-600 dark:text-blue-400" />}
                <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-slate-200">{o.bill.name}</span>
                <span className={cx('text-xs', o.overdue ? 'font-semibold text-red-700 dark:text-red-400' : 'text-slate-500')}>{relativeDay(o.date)}</span>
                <span className="w-16 text-right text-xs font-medium tabular-nums">{fmt(o.bill.amount, { decimals: 0 })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Insights({ data, month }) {
  const { fmt } = useApp();
  const items = useMemo(
    () => spendingInsights({ transactions: data.transactions, categories: data.categories, mk: month, currencyFmt: (v) => fmt(v, { decimals: 0 }) }),
    [data.transactions, data.categories, month, fmt]
  );
  const icon = { up: [TrendingUp, 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40'], down: [TrendingDown, 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'], good: [PiggyBank, 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'], info: [Lightbulb, 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'] };
  return (
    <Card>
      <CardHeader title="Insights" subtitle="Patterns in your spending this month" />
      {!items.length ? (
        <EmptyState icon={Lightbulb} title="Not enough data yet">Insights appear after a month or two of transactions.</EmptyState>
      ) : (
        <ul className="space-y-3 px-5 pb-5">
          {items.map((it, i) => {
            const [I, cls] = icon[it.kind] || icon.info;
            return (
              <li key={i} className="flex gap-3">
                <div className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', cls)}><I size={14} /></div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{it.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{it.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard({ params }) {
  const { data } = useStore();
  const { fmt, fmt0, openAddTx, navigate } = useApp();
  const [month, setMonth] = useState(params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : currentMonth());
  const { transactions } = data;

  const cmp = useMemo(() => monthComparison(transactions, month), [transactions, month]);
  // No snapshots yet? Show the live total from account balances instead.
  const accountsNet = useMemo(
    () => (data.accounts.some((a) => a.balanceDate && !a.archived) ? snapshotTotals(accountsToSnapshot(data.accounts, data.transactions)).net : null),
    [data.accounts, data.transactions]
  );
  const isEmpty = !transactions.length && !data.netWorth.length;

  // Net worth tile: live account balances for the current month, otherwise the snapshot for that month.
  const live = useMemo(() => (cmp.isCurrent ? currentNetWorth(data) : null), [cmp.isCurrent, data]);
  const snaps = useMemo(() => sortedSnapshots(data.netWorth).map((s) => ({ date: s.date, net: snapshotTotals(s).net })), [data.netWorth]);
  const hero = useMemo(() => {
    if (live?.source === 'accounts') {
      const monthStart = `${month}-01`;
      const before = [...snaps].reverse().find((s) => s.date < monthStart);
      const history = [...snaps.filter((s) => s.date < live.asOf), { date: live.asOf, net: live.value }];
      return { value: live.value, delta: before ? live.value - before.net : null, label: before ? `since ${formatDate(before.date, { month: 'short', day: 'numeric' })} · live` : 'Live from your accounts', history };
    }
    const end = `${month}-31`;
    const upto = snaps.filter((s) => s.date <= end);
    const last = upto[upto.length - 1];
    const prev = upto[upto.length - 2];
    if (!last) return { value: accountsNet, delta: null, label: null, history: [] };
    return { value: last.net, delta: prev ? last.net - prev.net : null, label: prev ? `since ${formatDate(prev.date, { month: 'short', day: 'numeric' })}` : `as of ${formatDate(last.date)}`, history: upto };
  }, [live, snaps, month, accountsNet]);

  const prevLabel = cmp.isCurrent
    ? `vs ${formatDate(monthRange(shiftMonth(month, -1)).start, { month: 'short' })} 1–${cmp.day}`
    : `vs ${formatMonth(shiftMonth(month, -1), 'short')}`;
  const rateDelta = cmp.curWindow.rate != null && cmp.prev.rate != null ? cmp.curWindow.rate - cmp.prev.rate : null;

  return (
    <>
      <PageHeader
        title={greeting()}
        subtitle={cmp.isCurrent ? `${formatDate(todayISO(), { weekday: 'long', month: 'long', day: 'numeric' })}` : `Looking back at ${formatMonth(month)}`}
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <Button variant="primary" icon={Plus} onClick={() => openAddTx()}>Add</Button>
          </>
        }
      />
      {isEmpty && <Welcome />}

      <NetWorthHero
        value={hero.value}
        deltaAmt={hero.delta}
        deltaLabel={hero.label}
        history={hero.history}
        emptyAction={hero.value == null && <button type="button" className="font-medium text-slate-900 underline underline-offset-4 dark:text-white" onClick={() => navigate('accounts')}>Add your account balances</button>}
      />

      <MonthStats
        items={[
          { label: cmp.isCurrent ? 'Income this month' : 'Income', value: fmt0(cmp.cur.income), delta: <DeltaBadge value={pctChange(cmp.curWindow.income, cmp.prev.income)} goodWhen="up" />, sub: prevLabel },
          { label: cmp.isCurrent ? 'Spent this month' : 'Spending', value: fmt0(cmp.cur.expense), delta: <DeltaBadge value={pctChange(cmp.curWindow.expense, cmp.prev.expense)} goodWhen="down" />, sub: prevLabel },
          { label: 'Saved', value: fmt(cmp.cur.net, { decimals: 0, sign: cmp.cur.net < 0 }), valueClass: cmp.cur.net < 0 ? 'text-red-600 dark:text-red-400' : '', sub: cmp.cur.income ? `of ${fmt0(cmp.cur.income)} earned` : 'No income logged yet' },
          { label: 'Savings rate', value: cmp.cur.rate == null ? '—' : `${cmp.cur.rate.toFixed(1)}%`, delta: <DeltaBadge value={rateDelta} goodWhen="up" suffix=" pts" title="Change in percentage points" />, sub: prevLabel },
        ]}
      />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <CashFlowCard transactions={transactions} month={month} onSelectMonth={setMonth} />
        <SpendingDonut transactions={transactions} month={month} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <RecentActivity transactions={transactions} />
        <Alerts data={data} month={month} />
        <Insights data={data} month={month} />
      </div>
      {cmp.isCurrent && (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Info size={12} /> Month-over-month badges compare the same days of each month, so a partial month is compared fairly.
        </p>
      )}
    </>
  );
}
