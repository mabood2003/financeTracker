import { useEffect, useState } from 'react';
import { Building2, CalendarClock, Database, LayoutDashboard, Menu, Monitor, Moon, PiggyBank, Plus, Receipt, Settings, Sun, Target, X } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { cx } from './ui.jsx';
import { AutoSaveStatus } from './AutoSave.jsx';
import { SyncStatus } from './Sync.jsx';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'accounts', label: 'Accounts', icon: Building2 },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'budgets', label: 'Budgets & Categories', icon: PiggyBank },
  { id: 'recurring', label: 'Bills & Subscriptions', icon: CalendarClock },
  { id: 'goals', label: 'Goals & Net Worth', icon: Target },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 dark:bg-slate-100">
        <svg viewBox="0 0 32 32" className="h-4 w-4" aria-hidden="true">
          <path d="M8 21l5.5-6 4.5 3.5L24 11" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" className="stroke-white dark:stroke-slate-900" />
        </svg>
      </div>
      <div className="font-display text-[24px] leading-none text-slate-900 dark:text-white">Ledger</div>
    </div>
  );
}

function ThemeSwitch() {
  const { data, actions } = useStore();
  const opts = [
    { v: 'light', icon: Sun, label: 'Light' },
    { v: 'dark', icon: Moon, label: 'Dark' },
    { v: 'system', icon: Monitor, label: 'System' },
  ];
  return (
    <div className="flex rounded-full bg-slate-200/60 p-0.5 dark:bg-white/[0.06]" role="radiogroup" aria-label="Theme">
      {opts.map(({ v, icon: Icon, label }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={data.settings.theme === v}
          title={label}
          onClick={() => actions.setSettings({ theme: v })}
          className={cx(
            'flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition-colors',
            data.settings.theme === v ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(0,0,0,0.08)] dark:bg-white/15 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          )}
        >
          <Icon size={14} /> {label}
        </button>
      ))}
    </div>
  );
}

function NavContent({ active, onNavigate, onOpenSettings, onAfter }) {
  const { data } = useStore();
  const { openAddTx } = useApp();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5 pb-4"><Logo /></div>
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => { openAddTx(); onAfter?.(); }}
          className="flex w-full items-center justify-between rounded-full bg-slate-900 py-2 pr-2.5 pl-4 text-sm font-medium text-white transition-colors hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
        >
          <span className="flex items-center gap-2"><Plus size={16} /> Add transaction</span>
          <kbd className="rounded-full border border-white/25 px-1.5 text-[10px] font-normal opacity-70 dark:border-slate-900/20">N</kbd>
        </button>
      </div>
      <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => { onNavigate(id); onAfter?.(); }}
            aria-current={active === id ? 'page' : undefined}
            className={cx(
              'flex w-full items-center gap-3 rounded-full px-3.5 py-2 text-left text-sm transition-colors',
              active === id
                ? 'bg-slate-200/70 font-medium text-slate-900 dark:bg-white/10 dark:text-white'
                : 'text-slate-600 hover:bg-slate-200/40 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-white'
            )}
          >
            <Icon size={17} strokeWidth={1.75} />
            {label}
          </button>
        ))}
      </nav>
      <div className="space-y-3 p-3">
        {data.settings.sampleLoaded && (
          <div className="flex items-center gap-2 rounded-full border border-amber-300/70 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-500/30 dark:text-amber-300">
            <Database size={14} /> Sample data is loaded
          </div>
        )}
        <div className="space-y-1">
          <SyncStatus onAfter={onAfter} />
          <AutoSaveStatus onAfter={onAfter} />
        </div>
        <ThemeSwitch />
        <button
          type="button"
          onClick={() => { onOpenSettings(); onAfter?.(); }}
          className="flex w-full items-center gap-3 rounded-full px-3.5 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-200/40 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
        >
          <Settings size={17} strokeWidth={1.75} /> Settings & Data
        </button>
      </div>
    </div>
  );
}

export default function Sidebar(props) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const fn = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [open]);
  return (
    <>
      {/* Desktop */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-r border-slate-200 lg:block dark:border-white/[0.07]">
        <NavContent {...props} />
      </aside>
      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-slate-200 bg-[#f7f6f3]/95 px-4 backdrop-blur lg:hidden dark:border-white/[0.07] dark:bg-[#121211]/95">
        <Logo />
        <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          <Menu size={20} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="anim-fade absolute inset-0 bg-slate-950/50" onClick={() => setOpen(false)} />
          <aside className="anim-pop absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-[#f7f6f3] shadow-2xl dark:bg-[#121211]">
            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute top-4 right-3 rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X size={18} />
            </button>
            <NavContent {...props} onAfter={() => setOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
