import { useStore } from '../lib/store.jsx';
import { accountType } from '../lib/defaults.js';
import { Select } from './ui.jsx';

/** Account picker grouped by bank. Archived accounts are hidden unless currently selected. */
export default function AccountSelect({ value, onChange, exclude, allowAll, allLabel = 'All accounts', className, ...rest }) {
  const { data } = useStore();
  const list = data.accounts.filter((a) => a.id !== exclude && (!a.archived || a.id === value));
  const groups = new Map();
  for (const a of list) {
    const key = a.institution || 'Other accounts';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  const sorted = [...groups.entries()].sort(([a], [b]) => (a === 'Other accounts' ? 1 : b === 'Other accounts' ? -1 : a.localeCompare(b)));
  const single = sorted.length === 1;
  const option = (a) => (
    <option key={a.id} value={a.id}>
      {a.name}{a.archived ? ' (archived)' : ''} — {accountType(a.type).label}
    </option>
  );
  return (
    <Select value={value || ''} onChange={(e) => onChange(e.target.value)} className={className} {...rest}>
      {allowAll && <option value="">{allLabel}</option>}
      {single ? sorted[0][1].map(option) : sorted.map(([inst, accs]) => <optgroup key={inst} label={inst}>{accs.map(option)}</optgroup>)}
    </Select>
  );
}

/** Pick a sensible default account id of a given type (first non-archived match, else first account). */
export function defaultAccountId(accounts, types, exclude) {
  const ok = accounts.filter((a) => !a.archived && a.id !== exclude);
  for (const t of [].concat(types)) {
    const hit = ok.find((a) => a.type === t);
    if (hit) return hit.id;
  }
  return ok[0]?.id || accounts[0]?.id || '';
}
