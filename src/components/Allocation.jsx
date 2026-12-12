import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Sector, Tooltip } from 'recharts';
import { useApp } from '../lib/app.jsx';
import { OTHER_COLOR, assetClass, themedColor } from '../lib/defaults.js';
import { TooltipBox } from './charts.jsx';
import { cx } from './ui.jsx';

/** Theme-aware color for an asset class (Other → neutral gray). */
export function useClassColor() {
  const { isDark } = useApp();
  return (id) => {
    const c = assetClass(id).color;
    return c ? themedColor(c, isDark) : isDark ? OTHER_COLOR.dark : OTHER_COLOR.light;
  };
}

/** Thin stacked bar of an allocation. Segments are separated by a 2px surface gap. */
export function AllocationBar({ allocation, className, height = 8 }) {
  const color = useClassColor();
  const { fmt0 } = useApp();
  if (!allocation.length) return null;
  return (
    <div className={cx('flex w-full gap-[2px] overflow-hidden rounded-full', className)} style={{ height }} role="img"
      aria-label={allocation.map((a) => `${a.label} ${a.pct.toFixed(0)}%`).join(', ')}>
      {allocation.map((a) => (
        <div key={a.id} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${a.pct}%`, minWidth: 3, background: color(a.id) }}
          title={`${a.label}: ${fmt0(a.value)} (${a.pct.toFixed(1)}%)`} />
      ))}
    </div>
  );
}

/** Legend list doubling as the table view: class, amount, percent. */
export function AllocationLegend({ allocation, compact }) {
  const color = useClassColor();
  const { fmt0 } = useApp();
  return (
    <ul className={cx('space-y-2', compact && 'space-y-1.5')}>
      {allocation.map((a) => (
        <li key={a.id} className="flex items-center gap-2.5 text-sm">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color(a.id) }} />
          <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">{a.label}</span>
          <span className="font-medium text-slate-900 tabular-nums dark:text-white">{fmt0(a.value)}</span>
          <span className="w-12 text-right text-xs text-slate-500 tabular-nums">{a.pct.toFixed(1)}%</span>
        </li>
      ))}
    </ul>
  );
}

function ActiveShape(props) {
  const { cx: x, cy: y, innerRadius, outerRadius, startAngle, endAngle, fill } = props;
  return <Sector cx={x} cy={y} innerRadius={innerRadius} outerRadius={outerRadius + 5} startAngle={startAngle} endAngle={endAngle} fill={fill} cornerRadius={3} />;
}

/** Donut of an allocation with the total in the middle. */
export function AllocationDonut({ allocation, total, label = 'Total', size = 200 }) {
  const color = useClassColor();
  const { chart, fmt0, fmtC } = useApp();
  const [active, setActive] = useState(null);
  const shown = active != null ? allocation[active] : null;
  const Tip = ({ active: on, payload }) => {
    if (!on || !payload?.length) return null;
    const p = payload[0].payload;
    return <TooltipBox title={p.label} rows={[{ label: 'Value', value: fmt0(p.value), color: color(p.id) }, { label: 'Share', value: `${p.pct.toFixed(1)}%` }]} />;
  };
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={allocation}
            dataKey="value"
            nameKey="label"
            innerRadius="68%"
            outerRadius="92%"
            paddingAngle={allocation.length > 1 ? 1.5 : 0}
            stroke={chart.surface}
            strokeWidth={2}
            cornerRadius={3}
            activeIndex={active ?? undefined}
            activeShape={ActiveShape}
            onMouseEnter={(_, i) => setActive(i)}
            onMouseLeave={() => setActive(null)}
            isAnimationActive={false}
          >
            {allocation.map((a) => <Cell key={a.id} fill={color(a.id)} />)}
          </Pie>
          <Tooltip content={<Tip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{shown ? shown.label : label}</span>
        <span className="text-lg font-semibold text-slate-900 tabular-nums dark:text-white">{shown ? `${shown.pct.toFixed(1)}%` : fmtC(total)}</span>
      </div>
    </div>
  );
}
