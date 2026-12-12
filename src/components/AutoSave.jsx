import { useEffect, useRef, useState } from 'react';
import { FolderCheck, FolderOpen, FolderSync, FolderX, TriangleAlert } from 'lucide-react';
import { dataSummary, isBlank, useAutoSave } from '../lib/autosave.jsx';
import { useStore } from '../lib/store.jsx';
import { useSync } from '../lib/sync.jsx';
import { readFileText } from '../lib/csv.js';
import { formatDate, toISO } from '../lib/dates.js';
import { Button, Modal, cx, useToast } from './ui.jsx';

function ago(iso, now) {
  if (!iso) return '';
  const s = (now - new Date(iso).getTime()) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  const d = new Date(iso);
  if (toISO(d) === toISO(new Date(now))) return `at ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  return formatDate(toISO(d));
}
function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'unknown time');

/** One-line status in the sidebar footer. */
export function AutoSaveStatus({ onAfter }) {
  const a = useAutoSave();
  const sync = useSync();
  const { data } = useStore();
  const now = useNow();
  if (!a?.supported || a.state === 'checking') return null;
  const row = 'flex w-full items-center gap-2 rounded-full px-3.5 py-1.5 text-left text-xs transition-colors';
  const click = (fn) => () => { fn(); onAfter?.(); };
  if (a.state === 'saved' || a.state === 'saving') {
    return (
      <div className={cx(row, 'text-slate-500 dark:text-slate-400')} title={`Saving to the “${a.folder}” folder on this computer`}>
        <FolderCheck size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="min-w-0 truncate">{a.state === 'saving' ? 'Saving…' : `Saved to ${a.folder} · ${ago(a.lastSavedAt, now)}`}</span>
      </div>
    );
  }
  if (a.state === 'off') {
    if (isBlank(data) || sync?.configured) return null; // synced data isn't only in this browser
    return (
      <button type="button" onClick={click(a.connect)} className={cx(row, 'border border-amber-300/70 text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10')}>
        <FolderX size={14} className="shrink-0" /> <span className="min-w-0 flex-1 truncate">Only saved in this browser</span> <span className="font-medium underline underline-offset-2">Fix</span>
      </button>
    );
  }
  const label = a.state === 'paused' ? 'Auto-save paused' : a.state === 'conflict' ? 'Choose which data to keep' : 'Can’t save to folder';
  const action = a.state === 'error' ? a.connect : a.resume;
  return (
    <button type="button" onClick={click(a.state === 'conflict' ? () => window.dispatchEvent(new Event('ledger:show-conflict')) : action)} className={cx(row, 'border border-amber-300/70 text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10')}>
      <TriangleAlert size={14} className="shrink-0" /> <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="font-medium underline underline-offset-2">{a.state === 'paused' ? 'Resume' : a.state === 'conflict' ? 'Choose' : 'Fix'}</span>
    </button>
  );
}

/** Banner above the page when auto-save needs a click (after a browser restart) or failed. */
export function AutoSaveBanner() {
  const a = useAutoSave();
  if (!a?.supported || !['paused', 'error'].includes(a.state)) return null;
  const paused = a.state === 'paused';
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300/70 bg-amber-50/70 px-4 py-2.5 text-sm dark:border-amber-500/30 dark:bg-amber-500/[0.07]" role="status">
      <FolderSync size={16} className="shrink-0 text-amber-700 dark:text-amber-400" />
      <p className="min-w-0 flex-1 text-amber-900 dark:text-amber-200">
        {paused
          ? <>Auto-save to <span className="font-medium">“{a.folder}”</span> is paused. Your browser asks again after it restarts.</>
          : a.error}
      </p>
      <Button size="sm" variant="primary" onClick={paused ? a.resume : a.connect}>{paused ? 'Resume auto-save' : 'Choose folder…'}</Button>
    </div>
  );
}

/** Shown when the folder and this browser hold different data and it isn't clear which is newer. */
export function AutoSaveConflict() {
  const a = useAutoSave();
  const { data } = useStore();
  const [hidden, setHidden] = useState(false);
  useEffect(() => { setHidden(false); }, [a?.conflict]);
  useEffect(() => {
    const show = () => setHidden(false);
    window.addEventListener('ledger:show-conflict', show);
    return () => window.removeEventListener('ledger:show-conflict', show);
  }, []);
  const c = a?.conflict;
  if (!c) return null;
  const opt = 'flex w-full items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-left transition-colors hover:border-slate-400 hover:bg-slate-50 dark:border-white/10 dark:hover:border-white/25 dark:hover:bg-white/[0.04]';
  return (
    <Modal open={!hidden} onClose={() => setHidden(true)} title="Which data should Ledger keep?" subtitle={`Your save folder “${c.dir.name}” and this browser have different data.`} size="sm">
      <div className="space-y-2">
        <button type="button" className={opt} onClick={() => a.resolveConflict('file')}>
          <FolderOpen size={18} className="mt-0.5 shrink-0 text-slate-500" />
          <span><span className="block text-sm font-medium text-slate-900 dark:text-white">Use the save folder</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{dataSummary(c.file)} · saved {when(c.file.savedAt)}</span></span>
        </button>
        <button type="button" className={opt} onClick={() => a.resolveConflict('browser')}>
          <FolderCheck size={18} className="mt-0.5 shrink-0 text-slate-500" />
          <span><span className="block text-sm font-medium text-slate-900 dark:text-white">Keep this browser’s data</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{dataSummary(data)} · writes it to the folder</span></span>
        </button>
        <button type="button" className={opt} onClick={() => a.resolveConflict('merge')}>
          <FolderSync size={18} className="mt-0.5 shrink-0 text-slate-500" />
          <span><span className="block text-sm font-medium text-slate-900 dark:text-white">Merge both</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">Keeps everything from each; identical entries aren’t doubled</span></span>
        </button>
      </div>
      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">Whichever you pick, a copy of the other is kept in the folder’s <span className="font-mono">backups</span> folder.</p>
    </Modal>
  );
}

/** Settings → Save folder. */
export function AutoSaveSettings() {
  const a = useAutoSave();
  const now = useNow();
  if (!a) return null;
  if (!a.supported) {
    return (
      <p className="text-sm text-slate-600 dark:text-slate-400">
        This browser can’t save to a folder automatically. Use Chrome or Edge for automatic file saves, or export a JSON backup regularly.
      </p>
    );
  }
  const on = ['saved', 'saving', 'checking'].includes(a.state);
  return (
    <>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Browsers can wipe their storage when you clear history or close them. With a save folder, every change is also written to
        <span className="font-mono text-[13px]"> ledger.json</span> on your computer, with a dated copy each day in <span className="font-mono text-[13px]">backups</span>.
      </p>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
        {on ? <FolderCheck size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" /> : a.state === 'off' ? <FolderX size={18} className="shrink-0 text-slate-400" /> : <TriangleAlert size={18} className="shrink-0 text-amber-600" />}
        <div className="min-w-0 flex-1 text-sm">
          {a.state === 'off' ? (
            <p className="text-slate-700 dark:text-slate-300">Not set up. Your data is only in this browser.</p>
          ) : (
            <>
              <p className="font-medium text-slate-900 dark:text-white">“{a.folder}”</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {a.state === 'saved' ? `Last saved ${ago(a.lastSavedAt, now)}` : a.state === 'saving' || a.state === 'checking' ? 'Saving…' : a.state === 'paused' ? 'Paused until you allow access again' : a.state === 'conflict' ? 'Waiting for you to choose which data to keep' : a.error}
              </p>
            </>
          )}
        </div>
        {a.state === 'off' && <Button size="sm" variant="primary" icon={FolderOpen} onClick={a.connect}>Choose folder…</Button>}
        {a.state === 'paused' && <Button size="sm" variant="primary" onClick={a.resume}>Resume</Button>}
        {a.state !== 'off' && <Button size="sm" onClick={a.connect}>Change…</Button>}
        {a.state !== 'off' && <Button size="sm" variant="ghost" onClick={a.disconnect}>Stop</Button>}
      </div>
      {a.state === 'off' && <p className="text-xs text-slate-500 dark:text-slate-400">Tip: make a new folder such as Documents\Ledger. If you’ve saved before, pick that same folder and your data comes back.</p>}
    </>
  );
}

/** On the welcome screen: get data back after browser storage was wiped. */
export function RestoreOptions() {
  const a = useAutoSave();
  const { actions } = useStore();
  const toast = useToast();
  const sync = useSync();
  const fileRef = useRef(null);
  if (sync?.configured) return null;
  if (a?.state !== 'off' && a?.state !== 'unsupported') return null;
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await readFileText(file));
      if (!parsed || !Array.isArray(parsed.transactions)) throw new Error('not a Ledger backup');
      actions.replaceAll(parsed);
      toast(`Restored ${dataSummary(parsed)} from ${file.name}`);
    } catch (err) {
      toast(`Couldn't read that file: ${err.message}`, { tone: 'error', duration: 8000 });
    }
  };
  return (
    <div className="mt-5 border-t border-slate-200 pt-4 text-sm dark:border-white/[0.08]">
      <span className="text-slate-600 dark:text-slate-400">Used Ledger before?</span>{' '}
      {a.supported && <button type="button" onClick={a.restore} className="font-medium text-slate-900 underline underline-offset-4 dark:text-white">Restore from your save folder</button>}
      {a.supported && <span className="text-slate-400"> or </span>}
      <button type="button" onClick={() => fileRef.current?.click()} className="font-medium text-slate-900 underline underline-offset-4 dark:text-white">{a.supported ? 'open a backup file' : 'Open a backup file'}</button>
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
      <div className="mt-1.5">
        <span className="text-slate-600 dark:text-slate-400">Using Ledger on another device?</span>{' '}
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('ledger:sync-setup', { detail: 'setup' }))} className="font-medium text-slate-900 underline underline-offset-4 dark:text-white">Link this device</button>
      </div>
    </div>
  );
}
