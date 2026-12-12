import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, CheckCircle2, Flag, Lightbulb, Mountain, Pencil, Trash2, TrendingUp } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { PALETTE, themedColor } from '../lib/defaults.js';
import { addDays, daysBetween, formatDate, formatMonth, formatMonthShort, monthKey, monthsBetween, todayISO } from '../lib/dates.js';
import { averageMonthlySavings, currentNetWorth, netWorthPlan, snapshotTotals, snapshotTrend, sortedSnapshots } from '../lib/finance.js';
import { parseAmount } from '../lib/format.js';
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, Segmented, cx, useToast } from '../components/ui.jsx';
import { LegendItem, TooltipBox, axisProps } from '../components/charts.jsx';

/** Everything the goal UI needs, computed once. Returns null when no goal is set. */
export function useNetWorthGoal() {
  const { data } = useStore();
  return useMemo(() => {
    const goal = data.netWorthGoal;
    const current = currentNetWorth(data);
    if (!goal || !current) return { goal, current, plan: null };
    const savings = averageMonthlySavings(data.transactions, 3);
    const trend = snapshotTrend(data.netWorth);
    const pace = savings ? savings.savings : trend ? trend.perMonth : null;
    const plan = netWorthPlan({ current: current.value, invested: current.invested, target: goal.target, targetDate: goal.targetDate, annualReturn: goal.annualReturn, pace });
    const start = goal.startValue != null && goal.startDate ? { value: goal.startValue, date: goal.startDate } : null;
    const span = start ? goal.target - start.value : goal.target;
    const progress = span > 0 ? Math.max(0, Math.min(100, ((current.value - (start?.value || 0)) / span) * 100)) : 100;
    const timePct = start && goal.targetDate > start.date ? Math.max(0, Math.min(100, (daysBetween(start.date, todayISO()) / daysBetween(start.date, goal.targetDate)) * 100)) : null;
    let status = 'none';
    if (plan.reached) status = 'done';
    else if (goal.targetDate <= todayISO()) status = 'late';
    else if (pace != null) status = pace >= plan.required * 0.98 ? 'on' : pace >= plan.required * 0.75 ? 'close' : 'behind';
    return { goal, current, plan, savings, trend, pace, paceSource: savings ? 'savings' : trend ? 'trend' : null, start, progress, timePct, status };
  }, [data]);
}

export const GOAL_STATUS = {
  done: { label: 'Goal reached', tone: 'green', icon: CheckCircle2 },
  on: { label: 'On track', tone: 'green', icon: CheckCircle2 },
  close: { label: 'Slightly behind', tone: 'amber', icon: TrendingUp },
  behind: { label: 'Behind', tone: 'red', icon: TrendingUp },
  late: { label: 'Past target date', tone: 'red', icon: CalendarClock },
  none: { label: 'Needs a few months of data', tone: 'slate', icon: Lightbulb },
};

const RETURN_PRESETS = [
  { value: '0', label: '0%' },
  { value: '3', label: '3%' },
  { value: '5', label: '5%' },
  { value: '7', label: '7%' },
];

function GoalModal({ onClose }) {
  const { data, actions } = useStore();
  const { fmt0 } = useApp();
  const toast = useToast();
  const existing = data.netWorthGoal;
  const current = currentNetWorth(data);
  const [f, setF] = useState(() => ({
    target: existing ? String(existing.target) : '',
    targetDate: existing?.targetDate || `${Number(todayISO().slice(0, 4)) + 5}-12-31`,
    annualReturn: String(existing?.annualReturn ?? 5),
  }));
  const [errors, setErrors] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    const e = {};
    const target = parseAmount(f.target);
    const ret = parseFloat(f.annualReturn);
    if (!(target > 0)) e.target = 'Enter a target amount';
    if (!f.targetDate || f.targetDate <= todayISO()) e.targetDate = 'Pick a future date';
    if (!isFinite(ret) || ret < -20 || ret > 30) e.annualReturn = 'Between −20% and 30%';
    setErrors(e);
    if (Object.keys(e).length) return;
    actions.setNetWorthGoal({
      ...existing,
      sample: undefined,
      target,
      targetDate: f.targetDate,
      annualReturn: ret,
      // Progress is measured from where you were when the goal was set.
      startValue: existing?.startValue ?? current?.value ?? 0,
      startDate: existing?.startDate ?? todayISO(),
    });
    toast(existing ? 'Net worth goal updated' : 'Net worth goal set');
    onClose();
  };
  return (
    <>
      <Modal open onClose={onClose} size="sm" title={existing ? 'Edit net worth goal' : 'Set a net worth goal'}
        subtitle={current ? `You're at ${fmt0(current.value)} today.` : 'Add account balances or a snapshot first so we know where you are today.'}
        footer={<>
          {existing && <Button variant="dangerGhost" icon={Trash2} className="mr-auto" onClick={() => setConfirmDelete(true)}>Remove</Button>}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{existing ? 'Save' : 'Set goal'}</Button>
        </>}>
        <div className="space-y-3" onKeyDown={(e) => e.key === 'Enter' && save()}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Target net worth" error={errors.target}><Input inputMode="decimal" className="tnum" value={f.target} onChange={(e) => set('target', e.target.value)} placeholder="e.g. 250,000" /></Field>
            <Field label="By" error={errors.targetDate}><Input type="date" min={addDays(todayISO(), 1)} value={f.targetDate} onChange={(e) => set('targetDate', e.target.value)} /></Field>
          </div>
          <Field label="Expected yearly investment return" error={errors.annualReturn}
            hint="Applied to your investment accounts and to what you add each month. Long-run balanced portfolios have averaged roughly 4–6% before inflation; 0% ignores growth.">
            <div className="flex items-center gap-2">
              <Input inputMode="decimal" className="tnum w-24" value={f.annualReturn} onChange={(e) => set('annualReturn', e.target.value)} aria-label="Annual return percent" />
              <span className="text-sm text-slate-500">%</span>
              <Segmented size="sm" value={RETURN_PRESETS.some((p) => p.value === f.annualReturn) ? f.annualReturn : ''} onChange={(v) => set('annualReturn', v)} options={RETURN_PRESETS} />
            </div>
          </Field>
        </div>
      </Modal>
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Remove net worth goal?" confirmLabel="Remove"
        onConfirm={() => { actions.setNetWorthGoal(null); toast('Net worth goal removed'); onClose(); }}>
        <p>Your snapshots and accounts aren't affected.</p>
      </ConfirmDialog>
    </>
  );
}

function Breakdown({ amount }) {
  const { fmt0 } = useApp();
  const items = [
    ['per week', (amount * 12) / 52],
    ['per paycheque (every 2 weeks)', (amount * 12) / 26],
    ['per day', (amount * 12) / 365],
    ['per year', amount * 12],
  ];
  return (
    <dl className="divide-y divide-slate-200 text-sm dark:divide-white/[0.08]">
      {items.map(([l, v]) => (
        <div key={l} className="flex items-baseline justify-between py-2">
          <dt className="text-slate-600 dark:text-slate-400">{l[0].toUpperCase() + l.slice(1)}</dt>
          <dd className="font-medium text-slate-900 tabular-nums dark:text-white">{fmt0(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Composition({ g }) {
  const { fmt0, isDark } = useApp();
  const { plan, current, goal } = g;
  const growth = plan.growthExisting + plan.growthOnContributions;
  const parts = [
    { label: "Today's net worth", value: Math.max(0, current.value), color: themedColor(PALETTE[0].light, isDark) },
    { label: 'Your monthly saving', value: plan.contributions, color: themedColor(PALETTE[2].light, isDark) },
    { label: 'Investment growth', value: growth, color: themedColor(PALETTE[6].light, isDark) },
  ].filter((p) => p.value > 0.5);
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <Card>
      <CardHeader title={`Where ${fmt0(goal.target)} comes from`} subtitle={`If you follow the plan for ${plan.months} months`} />
      <div className="px-5 pb-5">
        <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${fmt0(p.value)}`).join(', ')}>
          {parts.map((p) => <div key={p.label} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${fmt0(p.value)}`} />)}
        </div>
        <ul className="mt-4 space-y-2.5">
          {parts.map((p) => (
            <li key={p.label} className="flex items-center gap-2.5 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
              <span className="flex-1 text-slate-700 dark:text-slate-300">{p.label}</span>
              <span className="font-medium text-slate-900 tabular-nums dark:text-white">{fmt0(p.value)}</span>
              <span className="w-10 text-right text-xs text-slate-500 tabular-nums">{((p.value / total) * 100).toFixed(0)}%</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Assumes {goal.annualReturn}%/yr on your {fmt0(current.invested)} in investments and on what you add. Cash, property and debts are held flat — paying down debt also counts as saving.
        </p>
      </div>
    </Card>
  );
}

function PaceCard({ g }) {
  const { fmt0 } = useApp();
  const { plan, goal, pace, savings, trend, paceSource } = g;
  if (pace == null) {
    return (
      <Card>
        <CardHeader title="Your current pace" />
        <EmptyState icon={Lightbulb} title="Not enough history yet">Once you have a full month of income and expenses (or a couple of snapshots), we'll compare your actual saving to the plan.</EmptyState>
      </Card>
    );
  }
  const short = plan.shortfall;
  const ahead = short <= 0;
  // A later date that works at today's pace.
  const fixDate = plan.paceReachMk;
  return (
    <Card>
      <CardHeader title="Your current pace" subtitle={paceSource === 'savings' ? `Income minus expenses, average of the last ${savings.months} full month${savings.months > 1 ? 's' : ''}` : `Net worth change per month from your snapshots`} />
      <div className="px-5 pb-5">
        <div className="flex items-baseline gap-2">
          <span className={cx('text-[28px] leading-none font-semibold tabular-nums', pace < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white')}>{fmt0(pace)}</span>
          <span className="text-sm text-slate-500">/ month</span>
        </div>
        {paceSource === 'savings' && <div className="mt-1 text-xs text-slate-500 tabular-nums">{fmt0(savings.income)} in − {fmt0(savings.expense)} out{trend ? ` · snapshots show ${fmt0(trend.perMonth)}/mo incl. growth` : ''}</div>}
        <div className={cx('mt-4 rounded-xl px-3.5 py-3 text-sm', ahead ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200')}>
          {ahead ? (
            <><strong>You're on track.</strong> At this pace you'd have about {fmt0(plan.paceValueAtTarget)} by {formatDate(goal.targetDate, { month: 'short', year: 'numeric' })}{fixDate ? `, reaching ${fmt0(goal.target)} around ${formatMonth(fixDate, 'short')}` : ''}.</>
          ) : (
            <><strong>{fmt0(short)}/month short.</strong> At this pace you'd have about {fmt0(plan.paceValueAtTarget)} by {formatDate(goal.targetDate, { month: 'short', year: 'numeric' })}.</>
          )}
        </div>
        {!ahead && (
          <div className="mt-4">
            <div className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Ways to close the gap</div>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex gap-2"><span className="text-blue-600 dark:text-blue-400">•</span><span>Save <strong className="tabular-nums">{fmt0(short)}</strong> more a month{savings?.income > 0 ? ` (${((short / savings.income) * 100).toFixed(0)}% of your income)` : ''} — about {fmt0((short * 12) / 52)} a week.</span></li>
              {fixDate && <li className="flex gap-2"><span className="text-blue-600 dark:text-blue-400">•</span><span>Or keep your pace and move the date to <strong>{formatMonth(fixDate, 'short')}</strong>.</span></li>}
              <li className="flex gap-2"><span className="text-blue-600 dark:text-blue-400">•</span><span>Or aim for <strong className="tabular-nums">{fmt0(plan.paceValueAtTarget)}</strong> by your current date.</span></li>
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function WhatIf({ g }) {
  const { fmt0 } = useApp();
  const { plan, goal } = g;
  const [amount, setAmount] = useState(() => String(Math.round(Math.max(plan.required, g.pace || 0) / 50) * 50 || 500));
  const n = parseAmount(amount);
  let reach = null;
  if (n != null) for (let k = 1; k <= 600; k++) if (plan.valueAt(k, n) >= goal.target) { reach = k; break; }
  const atTarget = n != null ? plan.valueAt(plan.months, n) : null;
  const startMk = monthKey(todayISO());
  const chips = [['Plan', plan.required], ['My pace', g.pace], ['+25%', plan.required * 1.25]].filter(([, v]) => v != null && v > 0);
  return (
    <Card>
      <CardHeader title="What if…" subtitle="Try a different monthly amount" />
      <div className="px-5 pb-5">
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          I save
          <Input inputMode="decimal" className="tnum w-32 text-right font-semibold" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Monthly amount" />
          a month
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {chips.map(([label, v]) => (
            <button key={label} type="button" onClick={() => setAmount(String(Math.round(v)))} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
              {label} · {fmt0(v)}
            </button>
          ))}
        </div>
        {n != null && (
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.03]">
              <dt className="text-xs text-slate-500">You'd reach {fmt0(goal.target)}</dt>
              <dd className="mt-1 text-lg font-semibold text-slate-900 dark:text-white">{reach == null ? 'Not within 50 yrs' : formatMonth(addMonthsMk(startMk, reach), 'short')}</dd>
              {reach != null && <dd className={cx('text-xs', reach <= plan.months ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>{reach <= plan.months ? `${plan.months - reach} months early` : `${reach - plan.months} months late`}</dd>}
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.03]">
              <dt className="text-xs text-slate-500">By {formatDate(goal.targetDate, { month: 'short', year: 'numeric' })}</dt>
              <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums dark:text-white">{fmt0(atTarget)}</dd>
              <dd className={cx('text-xs', atTarget >= goal.target ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>{atTarget >= goal.target ? `${fmt0(atTarget - goal.target)} over the goal` : `${fmt0(goal.target - atTarget)} short`}</dd>
            </div>
          </dl>
        )}
      </div>
    </Card>
  );
}

function addMonthsMk(mk, n) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function ProjectionChart({ g }) {
  const { data } = useStore();
  const { chart, fmt0, fmtC } = useApp();
  const { plan, goal, pace, current } = g;
  const series = useMemo(() => {
    const rows = new Map();
    const row = (mk) => { if (!rows.has(mk)) rows.set(mk, { mk }); return rows.get(mk); };
    const startMk = monthKey(todayISO());
    const histFrom = addMonthsMk(startMk, -Math.min(36, Math.max(12, plan.months)));
    for (const s of sortedSnapshots(data.netWorth)) {
      const mk = s.date.slice(0, 7);
      if (mk < histFrom || mk >= startMk) continue;
      row(mk).history = snapshotTotals(s).net;
    }
    row(startMk).history = current.value;
    for (const p of plan.planPath) row(p.mk).plan = p.value;
    if (pace != null) for (let k = 0; k <= plan.months; k++) row(addMonthsMk(startMk, k)).pace = plan.valueAt(k, pace);
    return [...rows.values()].sort((a, b) => a.mk.localeCompare(b.mk));
  }, [data.netWorth, plan, pace, current.value]);

  const milestones = useMemo(() => {
    const startMk = monthKey(todayISO());
    const endMk = monthKey(goal.targetDate);
    const list = [];
    for (let y = Number(startMk.slice(0, 4)); y <= Number(endMk.slice(0, 4)); y++) {
      const mk = y === Number(endMk.slice(0, 4)) ? endMk : `${y}-12`;
      const k = monthsBetween(startMk, mk);
      if (k <= 0) continue;
      list.push({ mk, value: plan.valueAt(k, plan.required), final: mk === endMk });
    }
    // Keep the list short for long horizons: every few years plus the final one.
    if (list.length > 8) {
      const step = Math.ceil(list.length / 7);
      return list.filter((x, i) => x.final || i % step === step - 1);
    }
    return list;
  }, [plan, goal.targetDate]);

  const Tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload;
    const rows = [];
    if (p.history != null) rows.push({ label: 'Actual', value: fmt0(p.history), color: chart.net, strong: true });
    if (p.plan != null) rows.push({ label: 'Plan', value: fmt0(p.plan), color: chart.income });
    if (p.pace != null) rows.push({ label: 'Current pace', value: fmt0(p.pace), color: chart.s4 });
    return <TooltipBox title={formatMonth(p.mk)} rows={rows} />;
  };

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="The road to your goal" subtitle={`${formatMonth(monthKey(todayISO()), 'short')} → ${formatMonth(monthKey(goal.targetDate), 'short')}`} />
        <div className="px-3 pb-4">
          <div className="flex flex-wrap gap-4 px-2 pb-2">
            <LegendItem color={chart.net} label="Actual" line />
            <LegendItem color={chart.income} label="Plan" line />
            {pace != null && <LegendItem color={chart.s4} label="Current pace" line />}
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300"><Flag size={12} /> Goal {fmt0(goal.target)}</span>
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={chart.grid} />
                <XAxis dataKey="mk" tickFormatter={(mk) => (plan.months > 30 ? mk.slice(0, 4) : formatMonthShort(mk))} {...axisProps(chart)} minTickGap={28}
                  ticks={plan.months > 30 ? series.filter((r) => r.mk.endsWith('-01')).map((r) => r.mk) : undefined} interval={plan.months > 30 ? 0 : 'preserveStartEnd'} />
                <YAxis tickFormatter={fmtC} {...axisProps(chart)} axisLine={false} width={60} domain={[(min) => Math.min(0, min), (max) => Math.max(max, goal.target * 1.05)]} />
                <ReferenceLine y={goal.target} stroke={chart.muted} strokeDasharray="4 4" />
                <Tooltip content={<Tip />} cursor={{ stroke: chart.axis }} />
                <Line dataKey="history" stroke={chart.net} strokeWidth={2.5} dot={false} activeDot={{ r: 4, stroke: chart.surface, strokeWidth: 2 }} connectNulls type="monotone" isAnimationActive={false} />
                <Line dataKey="plan" stroke={chart.income} strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={{ r: 4, stroke: chart.surface, strokeWidth: 2 }} connectNulls type="monotone" isAnimationActive={false} />
                {pace != null && <Line dataKey="pace" stroke={chart.s4} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: chart.surface, strokeWidth: 2 }} connectNulls type="monotone" isAnimationActive={false} />}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Checkpoints" subtitle="Where the plan has you each year" />
        <ol className="relative mx-5 mb-5 space-y-3 border-l border-slate-200 pl-5 dark:border-white/10">
          {milestones.map((m) => (
            <li key={m.mk} className="relative">
              <span className={cx('absolute top-1 -left-[26px] flex h-3 w-3 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900', m.final ? 'bg-slate-900 dark:bg-slate-100' : 'bg-slate-300 dark:bg-slate-600')} />
              <div className="flex items-baseline justify-between gap-3">
                <span className={cx('text-sm', m.final ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300')}>{m.final ? `Goal date · ${formatMonth(m.mk, 'short')}` : `End of ${m.mk.slice(0, 4)}`}</span>
                <span className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">{fmt0(m.value)}</span>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

export default function NetWorthGoalSection() {
  const { fmt0 } = useApp();
  const g = useNetWorthGoal();
  const [editing, setEditing] = useState(false);
  const { goal, current, plan } = g;

  if (!goal) {
    return (
      <section>
        <Card className="flex flex-wrap items-center gap-6 p-6 sm:p-7">
          <div className="min-w-[240px] flex-1">
            <div className="text-[13px] text-slate-500 dark:text-slate-400">Net worth goal</div>
            <h2 className="font-display mt-1 text-[32px] leading-tight text-slate-900 dark:text-white">Where do you want to be?</h2>
            <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">
              Pick a number and a date. You'll see what to set aside each month and per paycheque, how that compares with what you actually save, and checkpoints for each year.
              {current && <> You're at <span className="font-medium text-slate-900 dark:text-white">{fmt0(current.value)}</span> today.</>}
            </p>
          </div>
          <Button variant="primary" onClick={() => setEditing(true)}>Set a goal</Button>
        </Card>
        {editing && <GoalModal onClose={() => setEditing(false)} />}
      </section>
    );
  }
  if (!plan) {
    return (
      <section>
        <Card><EmptyState icon={Mountain} title={`Goal: ${fmt0(goal.target)} by ${formatDate(goal.targetDate)}`} action={<Button size="sm" onClick={() => setEditing(true)}>Edit goal</Button>}>Add your account balances on the Accounts page (or a net worth snapshot) so we know where you're starting from.</EmptyState></Card>
        {editing && <GoalModal onClose={() => setEditing(false)} />}
      </section>
    );
  }
  const st = GOAL_STATUS[g.status];
  const monthsLeft = plan.months;
  return (
    <section>
      <Card className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr]">
        <div className="p-6 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-slate-500 dark:text-slate-400">Net worth goal</span>
            <Badge tone={st.tone}><st.icon size={12} /> {st.label}</Badge>
            <Button size="xs" variant="ghost" icon={Pencil} className="ml-auto" onClick={() => setEditing(true)}>Edit</Button>
          </div>
          <div className="font-display mt-2 text-[52px] leading-none text-slate-900 sm:text-[60px] dark:text-white">{fmt0(goal.target)}</div>
          <div className="mt-2 text-sm text-slate-600 dark:text-slate-400">by {formatDate(goal.targetDate, { month: 'long', day: 'numeric', year: 'numeric' })} · {monthsLeft} month{monthsLeft === 1 ? '' : 's'} to go</div>

          <div className="mt-8">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-slate-600 dark:text-slate-400">You're at <span className="font-medium text-slate-900 tabular-nums dark:text-white">{fmt0(current.value)}</span></span>
              <span className="font-medium text-slate-900 tabular-nums dark:text-white">{g.progress.toFixed(0)}%</span>
            </div>
            <div className="relative mt-2 h-2 rounded-full bg-slate-100 dark:bg-white/10">
              <div className="h-full rounded-full bg-slate-900 transition-[width] duration-700 dark:bg-slate-100" style={{ width: `${g.progress}%` }} />
              {g.timePct != null && <div className="absolute -top-1 -bottom-1 w-px bg-slate-400" style={{ left: `${g.timePct}%` }} title={`${g.timePct.toFixed(0)}% of the time has passed`} />}
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{g.start ? `Started at ${fmt0(g.start.value)} in ${formatDate(g.start.date, { month: 'short', year: 'numeric' })}` : 'Measured from $0'}</span>
              {g.timePct != null && <span>Marker shows {g.timePct.toFixed(0)}% of the time used</span>}
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-slate-50/70 p-6 sm:p-7 lg:rounded-r-xl lg:border-t-0 lg:border-l dark:border-white/[0.08] dark:bg-white/[0.02]">
          {plan.reached ? (
            <div className="flex h-full flex-col justify-center">
              <div className="font-display text-[32px] leading-tight text-slate-900 dark:text-white">You made it.</div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">You're {fmt0(current.value - goal.target)} past your goal. Time to set the next one?</p>
            </div>
          ) : (
            <>
              <div className="text-[13px] text-slate-500 dark:text-slate-400">Set aside each month</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-display text-[44px] leading-none text-slate-900 dark:text-white">{fmt0(plan.required)}</span>
              </div>
              <div className="mt-2 mb-5 text-xs text-slate-500 dark:text-slate-400">
                {plan.required < 1 ? 'Investment growth alone should get you there.' : `${fmt0(plan.gap)} to go, assuming ${goal.annualReturn}% yearly growth`}
              </div>
              {plan.required >= 1
                ? <Breakdown amount={plan.required} />
                : <p className="text-sm text-slate-600 dark:text-slate-400">Nothing extra needed. Keep investing and avoid new debt, or raise the target to go further.</p>}
            </>
          )}
        </div>
      </Card>

      {!plan.reached && (
        <>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <PaceCard g={g} />
            <Composition g={g} />
            <WhatIf g={g} />
          </div>
          <ProjectionChart g={g} />
        </>
      )}
      {current.source === 'snapshot' && (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Starting point is your latest snapshot ({formatDate(current.asOf)}). Add account balances on the Accounts page to keep it live.</p>
      )}
      {editing && <GoalModal onClose={() => setEditing(false)} />}
    </section>
  );
}

