import { Wallet } from 'lucide-react';
import { useApp } from '../lib/app.jsx';
import { PALETTE, themedColor } from '../lib/defaults.js';

/** Colored initials for a bank / institution name. Same name → same color. */
export default function BankAvatar({ name, size = 36 }) {
  const { isDark } = useApp();
  const label = (name || '?').trim();
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = themedColor(PALETTE[h % 10].light, isDark);
  const initials = label === 'Other accounts' ? '' : label.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-xl text-xs font-bold ring-1 ring-inset"
      style={{ width: size, height: size, background: `${color}1f`, color, '--tw-ring-color': `${color}33` }}
    >
      {initials || <Wallet size={Math.round(size * 0.45)} />}
    </div>
  );
}
