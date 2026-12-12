import { useMemo, useRef, useState } from 'react';
import { Download, FileJson, FileSpreadsheet, History, Trash2, Upload } from 'lucide-react';
import { readBackup, useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { CURRENCIES } from '../lib/format.js';
import { downloadFile, readFileText, toCSV } from '../lib/csv.js';
import { formatDate, toISO, todayISO } from '../lib/dates.js';
import { AutoSaveSettings } from './AutoSave.jsx';
import { SyncSettings } from './Sync.jsx';
import { Button, ConfirmDialog, Field, Modal, Segmented, Select, Toggle, useToast } from './ui.jsx';

export function transactionsToCSV(transactions, catName, accName = (x) => x) {
  const rows = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) => [
      t.date,
      t.type,
      t.type === 'expense' ? -t.amount : t.amount,
      t.type === 'transfer' ? '' : catName(t.categoryId),
      t.description,
      accName(t.account),
      t.toAccount ? accName(t.toAccount) : '',
      t.registered || '',
      (t.tags || []).join('; '),
      t.notes || '',
    ]);
  return toCSV(['Date', 'Type', 'Amount', 'Category', 'Description', 'Account', 'To Account', 'Registered', 'Tags', 'Notes'], rows);
}

function Section({ title, children }) {
  return (
    <div className="border-b border-slate-200 py-4 first:pt-0 last:border-0 last:pb-0 dark:border-slate-800">
      <h3 className="mb-3 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{title}</h3>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

export default function SettingsModal({ open, onClose }) {
  const { data, actions } = useStore();
  const { catName, accName } = useApp();
  const toast = useToast();
  const fileRef = useRef(null);
  const [pending, setPending] = useState(null); // parsed backup awaiting merge/replace choice
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  const usage = useMemo(() => {
    const bytes = new Blob([JSON.stringify(data)]).size;
    return bytes > 1e6 ? `${(bytes / 1e6).toFixed(2)} MB` : `${(bytes / 1e3).toFixed(1)} KB`;
  }, [data]);

  const exportJSON = () => {
    downloadFile(`ledger-backup-${todayISO()}.json`, JSON.stringify({ ...data, exportedAt: new Date().toISOString(), app: 'ledger' }, null, 2), 'application/json');
    toast('Backup downloaded');
  };
  const exportCSV = () => {
    downloadFile(`ledger-transactions-${todayISO()}.csv`, transactionsToCSV(data.transactions, catName, accName), 'text/csv');
    toast(`Exported ${data.transactions.length} transactions`);
  };

  const onPickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await readFileText(file));
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) throw new Error('Not a Ledger backup');
      setPending({ name: file.name, data: parsed });
    } catch (err) {
      toast(`Couldn't read that file: ${err.message}. To import bank statements, use "Import bank CSV" on the Transactions tab.`, { tone: 'error', duration: 8000 });
    }
  };

  const backup = useMemo(() => (open ? readBackup() : null), [open]);
  const backupData = () => { try { return JSON.parse(backup.raw); } catch { return null; } };

  const counts = (d) => `${d.accounts?.length || 0} accounts, ${d.transactions?.length || 0} transactions, ${d.recurring?.length || 0} bills, ${d.goals?.length || 0} goals, ${d.netWorth?.length || 0} net-worth snapshots`;

  return (
    <>
      <Modal open={open} onClose={onClose} title="Settings & Data" subtitle="Everything saves automatically on this device." size="md">
        <Section title="Preferences">
          <Field label="Currency" hint="Changes how amounts are displayed. Stored values are not converted.">
            <Select value={data.settings.currency} onChange={(e) => actions.setSettings({ currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {c.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Appearance">
            <Segmented
              value={data.settings.theme}
              onChange={(v) => actions.setSettings({ theme: v })}
              options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]}
            />
          </Field>
        </Section>

        <Section title="Sample data">
          <Toggle
            checked={data.settings.sampleLoaded}
            onChange={(on) => {
              actions.setSampleData(on);
              toast(on ? 'Sample data loaded — explore the dashboard' : 'Sample data removed. Your own entries were kept.');
            }}
            label="Load sample data"
            description="Adds 13 months of realistic demo transactions, bills, goals and net-worth history. Turning it off removes only the sample records."
          />
        </Section>

        <Section title="Sync across devices">
          <SyncSettings />
        </Section>

        <Section title="Save folder">
          <AutoSaveSettings />
        </Section>

        <Section title="Backup & restore">
          <div className="grid gap-2 sm:grid-cols-2">
            <Button icon={FileJson} onClick={exportJSON}>Export JSON backup</Button>
            <Button icon={FileSpreadsheet} onClick={exportCSV} disabled={!data.transactions.length}>Export transactions CSV</Button>
            <Button icon={Upload} onClick={() => fileRef.current?.click()} className="sm:col-span-2">Import JSON backup…</Button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onPickFile} />
          </div>
          {pending && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/40">
              <p className="font-medium text-slate-900 dark:text-white">{pending.name}</p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">{counts(pending.data)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="primary" icon={Download} onClick={() => { actions.mergeData(pending.data); setPending(null); toast('Backup merged — duplicates by ID were skipped'); }}>Merge with current</Button>
                <Button size="sm" variant="danger" onClick={() => setConfirmReplace(true)}>Replace everything</Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
              </div>
            </div>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">Currently stored: {counts(data)} · {usage}</p>
          {backup && backupData() && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
              <History size={16} className="shrink-0 text-slate-500" />
              <div className="min-w-0 flex-1 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-medium text-slate-800 dark:text-slate-200">Automatic copy from before the last app update</p>
                <p>Saved {formatDate(toISO(new Date(backup.savedAt)))} · {counts(backupData())}</p>
              </div>
              <Button size="sm" icon={Download} onClick={() => downloadFile(`ledger-pre-update-${toISO(new Date(backup.savedAt))}.json`, backup.raw, 'application/json')}>Download</Button>
              <Button size="sm" variant="ghost" onClick={() => setPending({ name: 'Pre-update copy', data: backupData() })}>Restore…</Button>
            </div>
          )}
        </Section>

        <Section title="Danger zone">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Clear all data</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Permanently deletes everything stored in this browser. Export a backup first.</p>
            </div>
            <Button variant="dangerGhost" icon={Trash2} onClick={() => setConfirmClear(true)}>Clear…</Button>
          </div>
        </Section>
      </Modal>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => { actions.clearAll(); toast('All data cleared'); onClose(); }}
        title="Clear all data?"
        confirmLabel="Delete everything"
        requireText="DELETE"
      >
        <p>This removes <strong>{counts(data)}</strong>, plus your categories, budgets and rules. This cannot be undone. If a save folder is set up, a copy of what was there is kept in its backups folder.</p>
        <Button size="sm" icon={FileJson} onClick={exportJSON}>Download a backup first</Button>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmReplace}
        onClose={() => setConfirmReplace(false)}
        onConfirm={() => { actions.replaceAll(pending.data); setPending(null); toast('Backup restored'); }}
        title="Replace all data?"
        confirmLabel="Replace"
      >
        <p>Your current data ({counts(data)}) will be overwritten by the backup. This cannot be undone.</p>
      </ConfirmDialog>
    </>
  );
}
