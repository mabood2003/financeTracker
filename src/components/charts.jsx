import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currentMonth, formatMonth, shiftMonth } from '../lib/dates.js';
import { IconButton } from './ui.jsx';

/** Shared tooltip shell for Recharts custom tooltips. */
export function TooltipBox({ title, rows, footer }) {
  return (
    <div className="min-w-[180px] rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-[0_8px_24px_-8px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-slate-900">
      {title && <div className="mb-1.5 font-semibold text-slate-900 dark:text-white">{title}</div>}
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              {r.color && <span className="inline-block h-2 w-2 rounded-full" style={{ background: r.color }} />}
              {r.label}
            </span>
            <span className={`font-medium tabular-nums ${r.strong ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-200'}`}>{r.value}</span>
          </div>
        ))}
      </div>
      {footer && <div className="mt-1.5 border-t border-slate-100 pt-1.5 text-slate-500 dark:border-slate-800 dark:text-slate-400">{footer}</div>}
    </div>
  );
}

export function LegendItem({ color, label, line }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
      {line ? <span className="inline-block h-0.5 w-3.5 rounded" style={{ background: color }} /> : <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} />}
      {label}
    </span>
  );
}

export function MonthPicker({ value, onChange, min }) {
  const isLatest = value >= currentMonth();
  return (
    <div className="inline-flex items-center rounded-full border border-slate-300 bg-white dark:border-white/15 dark:bg-transparent">
      <IconButton icon={ChevronLeft} label="Previous month" onClick={() => onChange(shiftMonth(value, -1))} disabled={min && value <= min} />
      <input
        type="month"
        value={value}
        max={currentMonth()}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="w-[150px] cursor-pointer bg-transparent px-1 text-center text-sm font-medium text-slate-800 focus:outline-none dark:text-slate-100 [&::-webkit-calendar-picker-indicator]:hidden"
        aria-label="Month"
        title={formatMonth(value)}
      />
      <IconButton icon={ChevronRight} label="Next month" onClick={() => onChange(shiftMonth(value, 1))} disabled={isLatest} />
    </div>
  );
}

/** Axis tick props shared by all charts. */
export const axisProps = (chart) => ({
  tick: { fill: chart.muted, fontSize: 11 },
  axisLine: { stroke: chart.axis },
  tickLine: false,
});
