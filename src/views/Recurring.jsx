import { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, CircleDollarSign, Pause, Pencil, Play, Plus, Repeat, Trash2, XOctagon, Zap } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { FREQUENCIES } from '../lib/defaults.js';
import AccountSelect, { defaultAccountId } from '../components/AccountSelect.jsx';
import { addDays, formatDate, parseISO, relativeDay, todayISO } from '../lib/dates.js';
import { monthlyCost, upcomingOccurrences } from '../lib/finance.js';
import { Badge, Button, Card, CardHeader, ColorDot, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select, Toggle, cx, useToast } from '../components/ui.jsx';

function BillModal({ bill, onClose }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const isNew = !bill?.id;
  const [f, setF] = useState(() => ({ name: '', amount: '', categoryId: 'cat-subscriptions', frequency: 'monthly', nextDue: todayISO(), account: defaultAccountId(data.accounts, ['credit', 'chequing']), autoPay: false, notes: '', ...bill }));
  const [errors, setErrors] = useState({});
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => {
    const amount = parseFloat(String(f.amount).replace(/[$,]/g, ''));
    const e = {};
    if (!f.name.trim()) e.name = 'Required';
    if (!isFinite(amount) || amount <= 0) e.amount = 'Enter an amount';
    if (!f.nextDue) e.nextDue = 'Required';
    setErrors(e);
    if (Object.keys(e).length) return;
    actions.saveBill({ ...f, name: f.name.trim(), amount });
    toast(isNew ? `Added ${f.name.trim()}` : 'Bill saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'New recurring bill' : `Edit ${bill.name}`} size="md"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save bill</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Rogers Internet" /></Field>
        <Field label="Amount" error={errors.amount}><Input inputMode="decimal" className="tnum" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0.00" /></Field>
        <Field label="Frequency">
          <Select value={f.frequency} onChange={(e) => set('frequency', e.target.value)}>
            {FREQUENCIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </Select>
        </Field>
        <Field label="Next due date" error={errors.nextDue}><Input type="date" value={f.nextDue} onChange={(e) => set('nextDue', e.target.value)} /></Field>
        <Field label="Category">
          <Select value={f.categoryId || ''} onChange={(e) => set('categoryId', e.target.value)}>
            {data.categories.filter((c) => c.type === 'expense').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Paid from">
          <AccountSelect value={f.account} onChange={(v) => set('account', v)} />
        </Field>
        <Field label="Notes"><Input value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="Optional" /></Field>
        <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2 dark:border-slate-800">
          <Toggle checked={!!f.autoPay} onChange={(v) => set('autoPay', v)} label="Auto-pay" description="Charged automatically. Overdue auto-pay bills can be logged in bulk with one click." />
        </div>
      </div>
    </Modal>
  );
}

export default function Recurring() {
  const { data, actions } = useStore();
  const { catColor, catName, accName, fmt, fmt0 } = useApp();
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const today = todayISO();

  const active = data.recurring.filter((b) => !b.paused);
  const monthly = active.reduce((s, b) => s + monthlyCost(b), 0);
  const occ = useMemo(() => upcomingOccurrences(data.recurring, 14, today), [data.recurring, today]);
  const due14 = occ.filter((o) => !o.overdue);
  const overdue = occ.filter((o) => o.overdue);
  const overdueAuto = overdue.filter((o) => o.bill.autoPay);
  const autoPct = active.length ? (active.filter((b) => b.autoPay).length / active.length) * 100 : 0;

  const days = Array.from({ length: 15 }, (_, i) => addDays(today, i));
  const byDay = new Map();
  for (const o of occ) {
    const key = o.overdue ? today : o.date;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(o);
  }

  const logPaid = (bill) => {
    const undo = actions.logBillPaid(bill.id);
    toast(`Logged ${bill.name} · ${fmt(bill.amount)} — added to Transactions`, { action: { label: 'Undo', onClick: undo }, duration: 7000 });
  };
  const logAllAuto = () => {
    // Log each overdue auto-pay occurrence on its due date, catching up multiple missed cycles.
    let count = 0;
    for (const o of overdueAuto) { actions.logBillPaid(o.bill.id, { date: o.date }); count++; }
    toast(`Logged ${count} auto-pay payment${count > 1 ? 's' : ''}`);
  };

  const sorted = [...data.recurring].sort((a, b) => (a.paused - b.paused) || a.nextDue.localeCompare(b.nextDue));

  return (
    <>
      <PageHeader title="Bills & Subscriptions" subtitle="Track recurring costs and log payments in one click." actions={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add bill</Button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Fixed monthly cost', value: fmt0(monthly), sub: `${active.length} active bill${active.length === 1 ? '' : 's'}`, icon: Repeat },
          { label: 'Yearly total', value: fmt0(monthly * 12), sub: 'Weekly & annual bills normalized', icon: CircleDollarSign },
          { label: 'Due next 14 days', value: fmt0(due14.reduce((s, o) => s + o.bill.amount, 0)), sub: `${due14.length} payment${due14.length === 1 ? '' : 's'}${overdue.length ? ` · ${overdue.length} overdue` : ''}`, icon: CalendarClock, tone: overdue.length ? 'text-red-600 dark:text-red-400' : '' },
          { label: 'On auto-pay', value: `${autoPct.toFixed(0)}%`, sub: `${active.filter((b) => b.autoPay).length} of ${active.length} bills`, icon: Zap },
        ].map((k) => (
          <Card key={k.label} className="p-5">
            <div className="flex items-center justify-between text-[13px] font-medium text-slate-500 dark:text-slate-400">{k.label}<k.icon size={16} className="text-slate-400" /></div>
            <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{k.value}</div>
            <div className={cx('mt-1 text-xs text-slate-500 dark:text-slate-400', k.tone)}>{k.sub}</div>
          </Card>
        ))}
      </div>

      {overdueAuto.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <Zap size={16} className="shrink-0" />
          <span className="flex-1">{overdueAuto.length} auto-pay bill{overdueAuto.length > 1 ? 's have' : ' has'} passed {overdueAuto.length > 1 ? 'their' : 'its'} due date and {overdueAuto.length > 1 ? 'were' : 'was'} probably charged: {overdueAuto.map((o) => o.bill.name).join(', ')}.</span>
          <Button size="sm" variant="primary" onClick={logAllAuto}>Log all as paid</Button>
        </div>
      )}

      <Card className="mt-4">
        <CardHeader title="Next 14 days" subtitle="Overdue bills are shown on today." />
        {!data.recurring.length ? (
          <EmptyState icon={CalendarClock} title="No recurring bills yet" action={<Button size="sm" icon={Plus} onClick={() => setEditing({})}>Add your first bill</Button>}>
            Add rent, utilities, phone, streaming and gym memberships to see what's coming up.
          </EmptyState>
        ) : (
          <>
            <div className="overflow-x-auto px-5 pb-2">
              <div className="grid min-w-[760px] grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5">
                {days.map((d) => {
                  const items = byDay.get(d) || [];
                  const total = items.reduce((s, o) => s + o.bill.amount, 0);
                  const dt = parseISO(d);
                  const hasOverdue = items.some((o) => o.overdue);
                  const weekend = dt.getDay() === 0 || dt.getDay() === 6;
                  return (
                    <div key={d} className={cx('flex min-h-[92px] flex-col rounded-lg border p-1.5 text-center', d === today ? 'border-blue-500 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30' : 'border-slate-200 dark:border-slate-800', weekend && d !== today && 'bg-slate-50 dark:bg-slate-950/40')}>
                      <div className="text-[10px] font-medium text-slate-500 uppercase">{dt.toLocaleDateString('en-CA', { weekday: 'short' })}</div>
                      <div className={cx('text-sm font-semibold', d === today ? 'text-blue-700 dark:text-blue-300' : 'text-slate-800 dark:text-slate-200')}>{dt.getDate()}</div>
                      <div className="mt-1 flex flex-wrap justify-center gap-0.5">
                        {items.slice(0, 6).map((o, i) => <ColorDot key={i} color={o.overdue ? '#d03b3b' : catColor(o.bill.categoryId)} size={7} />)}
                      </div>
                      {total > 0 && <div className={cx('mt-auto pt-1 text-[11px] font-medium tabular-nums', hasOverdue ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-300')}>{fmt0(total)}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
            {!occ.length ? (
              <p className="px-5 pb-5 text-sm text-slate-500">Nothing due in the next two weeks.</p>
            ) : (
              <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {occ.map((o) => (
                  <li key={o.bill.id + o.date} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                    <div className={cx('w-24 shrink-0 text-xs font-medium', o.overdue ? 'text-red-700 dark:text-red-400' : o.daysAway <= 2 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500')}>
                      {o.overdue && <XOctagon size={11} className="mr-1 inline" />}{relativeDay(o.date, today)}
                      <div className="font-normal text-slate-400">{formatDate(o.date, { month: 'short', day: 'numeric' })}</div>
                    </div>
                    <ColorDot color={catColor(o.bill.categoryId)} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{o.bill.name}</div>
                      <div className="text-xs text-slate-500">{catName(o.bill.categoryId)} · {accName(o.bill.account)}{o.bill.autoPay && ' · Auto-pay'}</div>
                    </div>
                    <span className="w-20 text-right text-sm font-semibold tabular-nums">{fmt(o.bill.amount)}</span>
                    {o.isNext ? (
                      <Button size="sm" variant={o.overdue ? 'primary' : 'secondary'} icon={CheckCircle2} onClick={() => logPaid(o.bill)}>Log as paid</Button>
                    ) : (
                      <Badge className="w-[104px] justify-center">Later cycle</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      {data.recurring.length > 0 && (
        <Card className="mt-4">
          <CardHeader title="All recurring bills" subtitle={`${fmt(monthly)} per month · ${fmt(monthly * 12)} per year`} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-y border-slate-100 text-left text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Bill</th>
                  <th className="px-3 py-2.5 font-medium">Frequency</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-2.5 text-right font-medium">Per month</th>
                  <th className="px-3 py-2.5 font-medium">Next due</th>
                  <th className="px-3 py-2.5 font-medium">Auto-pay</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sorted.map((b) => (
                  <tr key={b.id} className={cx('group hover:bg-slate-50 dark:hover:bg-slate-800/40', b.paused && 'opacity-50')}>
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <ColorDot color={catColor(b.categoryId)} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-800 dark:text-slate-200">{b.name} {b.paused && <Badge className="ml-1">Paused</Badge>}</div>
                          <div className="text-xs text-slate-500">{catName(b.categoryId)} · {accName(b.account)}{b.lastPaid ? ` · last paid ${formatDate(b.lastPaid, { month: 'short', day: 'numeric' })}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{FREQUENCIES.find((f) => f.id === b.frequency)?.label}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">{fmt(b.amount)}</td>
                    <td className="px-3 py-2.5 text-right text-slate-500 tabular-nums">{fmt(monthlyCost(b))}</td>
                    <td className={cx('px-3 py-2.5 whitespace-nowrap', !b.paused && b.nextDue < today ? 'font-medium text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-300')}>
                      {formatDate(b.nextDue)} <span className="text-xs text-slate-400">({relativeDay(b.nextDue, today)})</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <button type="button" role="switch" aria-checked={!!b.autoPay} aria-label={`Auto-pay for ${b.name}`} onClick={() => actions.saveBill({ ...b, autoPay: !b.autoPay })}
                        className={cx('relative inline-flex h-5 w-9 items-center rounded-full transition-colors', b.autoPay ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700')}>
                        <span className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', b.autoPay ? 'translate-x-4.5' : 'translate-x-0.5')} />
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-0.5">
                        {!b.paused && <Button size="xs" variant="ghost" icon={CheckCircle2} onClick={() => logPaid(b)}>Paid</Button>}
                        <IconButton icon={b.paused ? Play : Pause} label={b.paused ? 'Resume' : 'Pause'} size={14} onClick={() => actions.saveBill({ ...b, paused: !b.paused })} />
                        <IconButton icon={Pencil} label="Edit" size={14} onClick={() => setEditing(b)} />
                        <IconButton icon={Trash2} label="Delete" size={14} tone="danger" onClick={() => setDeleting(b)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {editing && <BillModal bill={editing.id ? editing : undefined} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} title={`Delete ${deleting?.name}?`} confirmLabel="Delete bill"
        onConfirm={() => { actions.deleteBill(deleting.id); toast('Bill deleted'); }}>
        <p>Past payments already logged in Transactions are kept.</p>
      </ConfirmDialog>
    </>
  );
}
