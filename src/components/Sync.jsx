import { useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { Cloud, CloudOff, Copy, History, KeyRound, QrCode, RefreshCw, Share, Smartphone, TriangleAlert } from 'lucide-react';
import { appUrl, isIOS, isStandalone, parseInvite, useSync } from '../lib/sync.jsx';
import { dataSummary } from '../lib/autosave.jsx';
import { useStore } from '../lib/store.jsx';
import { Button, ConfirmDialog, Field, Input, Modal, cx, useToast } from './ui.jsx';

const openSetup = (mode = 'setup') => window.dispatchEvent(new CustomEvent('ledger:sync-setup', { detail: mode }));

function ago(iso, now) {
  if (!iso) return 'not yet';
  const s = (now - new Date(iso).getTime()) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function useNow(ms = 20000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
const when = (iso) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Sidebar line. */
export function SyncStatus({ onAfter }) {
  const s = useSync();
  const now = useNow();
  if (!s?.configured) return null;
  const row = 'flex w-full items-center gap-2 rounded-full px-3.5 py-1.5 text-left text-xs transition-colors';
  if (['synced', 'syncing', 'checking', 'offline'].includes(s.state)) {
    const offline = s.state === 'offline';
    return (
      <button type="button" onClick={() => { s.syncNow(); onAfter?.(); }} title={offline ? s.error : 'Sync now'} className={cx(row, 'text-slate-500 hover:bg-slate-200/40 dark:text-slate-400 dark:hover:bg-white/[0.05]')}>
        {offline ? <CloudOff size={14} className="shrink-0" /> : <Cloud size={14} className={cx('shrink-0', s.state === 'synced' ? 'text-emerald-600 dark:text-emerald-400' : '')} />}
        <span className="min-w-0 truncate">{offline ? 'Offline · will sync later' : s.state === 'synced' ? `Synced · ${ago(s.lastSyncAt, now)}` : 'Syncing…'}</span>
      </button>
    );
  }
  const label = s.state === 'locked' ? 'Sync locked' : s.state === 'choose' ? 'Sync needs a choice' : 'Sync problem';
  const act = s.state === 'locked' ? () => openSetup('unlock') : s.state === 'choose' ? () => window.dispatchEvent(new Event('ledger:sync-choice')) : s.code === 'auth' ? () => openSetup('token') : () => openSetup('setup');
  return (
    <button type="button" onClick={() => { act(); onAfter?.(); }} title={s.error || ''} className={cx(row, 'border border-amber-300/70 text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10')}>
      <TriangleAlert size={14} className="shrink-0" /> <span className="min-w-0 flex-1 truncate">{label}</span> <span className="font-medium underline underline-offset-2">Fix</span>
    </button>
  );
}

function Steps({ children }) {
  return <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-600 marker:text-slate-400 dark:text-slate-300">{children}</ol>;
}
const A = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="font-medium text-slate-900 underline underline-offset-4 dark:text-white">{children}</a>;

/** Set up / unlock / new token. */
function SetupModal({ open, mode, onClose }) {
  const s = useSync();
  const toast = useToast();
  const invite = s?.invite;
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [link, setLink] = useState('');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    setRepo(invite?.repo || s?.repo || ''); setToken(invite?.token || (mode === 'unlock' ? s?.token || '' : '')); setPass(''); setConfirm(undefined); setErr(''); setLink(''); setBusy(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null;
  const fromLink = !!invite || mode === 'unlock';
  const onLink = (v) => {
    setLink(v);
    const inv = parseInvite(v);
    if (inv) { setRepo(inv.repo); setToken(inv.token); setErr(''); }
  };
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await s.connect({ repo, token: mode === 'unlock' ? s.token : token, passphrase: pass, confirm });
      if (r?.needsConfirm) { setConfirm(''); setBusy(false); return; }
      toast(r.existing ? 'Linked. Your data is syncing to this device.' : 'Sync is on. Your data is uploaded, encrypted.');
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };
  const title = mode === 'unlock' ? 'Unlock sync' : mode === 'token' ? 'Update GitHub token' : invite ? 'Link this device' : 'Sync across devices';
  return (
    <Modal open={open} onClose={() => { s.clearInvite(); onClose(); }} title={title} size="md"
      subtitle={mode === 'unlock' ? `Enter your passphrase to keep syncing with ${s.repo}.` : invite ? `Joining ${invite.repo}. Enter the passphrase you chose on your other device.` : 'Your data is encrypted on this device before it’s uploaded to your private GitHub repo.'}
      footer={<><Button variant="ghost" onClick={() => { s.clearInvite(); onClose(); }}>Cancel</Button><Button variant="primary" onClick={submit} disabled={busy}>{busy ? 'Connecting…' : confirm !== undefined ? 'Turn on sync' : mode === 'unlock' ? 'Unlock' : 'Connect'}</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        {mode === 'setup' && !invite && (
          <>
            <details className="group rounded-lg border border-slate-200 p-3 open:pb-4 dark:border-white/10" open={!repo}>
              <summary className="cursor-pointer text-sm font-medium text-slate-900 dark:text-white">First time? Do this once on GitHub (about 5 minutes)</summary>
              <div className="mt-3">
                <Steps>
                  <li><A href="https://github.com/new?name=ledger-data&visibility=private&description=Encrypted%20Ledger%20sync%20data">Create a new repository</A> named <span className="font-mono text-[13px]">ledger-data</span>. Make sure <strong>Private</strong> is selected, then click Create.</li>
                  <li><A href="https://github.com/settings/personal-access-tokens/new">Create a fine-grained token</A>:
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px]">
                      <li>Name: <span className="font-mono">Ledger</span>. Expiration: the longest offered.</li>
                      <li>Repository access: <strong>Only select repositories</strong> → <span className="font-mono">ledger-data</span>.</li>
                      <li>Permissions → Repository permissions → <strong>Contents: Read and write</strong>.</li>
                      <li>Generate, then copy the token (it starts with <span className="font-mono">github_pat_</span>).</li>
                    </ul>
                  </li>
                  <li>Paste both below and choose a passphrase.</li>
                </Steps>
              </div>
            </details>
            <Field label="Already set up on another device?" hint="Paste the link from Settings → Sync → Link a device, and the repo and token fill in.">
              <Input value={link} onChange={(e) => onLink(e.target.value)} placeholder="https://…#/link?r=…" />
            </Field>
          </>
        )}
        {!fromLink && (
          <>
            {mode === 'setup' && <Field label="Repository"><Input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="mabood2003/ledger-data" autoCapitalize="off" autoCorrect="off" spellCheck={false} /></Field>}
            <Field label="GitHub token" hint="Saved only on this device."><Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" /></Field>
          </>
        )}
        <Field label="Passphrase" hint={confirm !== undefined ? undefined : 'The same on every device. It never leaves your devices.'}>
          <Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" autoFocus={fromLink} />
        </Field>
        {confirm !== undefined && (
          <>
            <Field label="Type it again"><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" autoFocus /></Field>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <KeyRound size={14} className="mr-1 inline -translate-y-px" />
              Write this passphrase down somewhere safe. If you forget it, the synced copy can’t be unlocked (your devices keep their own copies).
            </p>
          </>
        )}
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{err}</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/** QR code + link for adding a phone. */
function LinkModal({ open, onClose }) {
  const s = useSync();
  const toast = useToast();
  const svg = useMemo(() => {
    if (!s?.inviteUrl) return '';
    const qr = qrcode(0, 'M');
    qr.addData(s.inviteUrl);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 3, scalable: true });
  }, [s?.inviteUrl]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(s.inviteUrl); toast('Link copied. It contains your token, so only send it to yourself.'); } catch { toast('Couldn’t copy. Long-press the link to copy it.', { tone: 'error' }); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Link a device" subtitle="Scan with your phone’s camera, then enter your passphrase." size="md">
      <div className="grid gap-5 sm:grid-cols-[200px_1fr]">
        <div className="mx-auto w-[200px] rounded-xl bg-white p-1 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} aria-label="QR code for linking a device" />
        <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p className="flex gap-2"><Smartphone size={16} className="mt-0.5 shrink-0" /><span><strong className="text-slate-900 dark:text-white">Android:</strong> scan, open in Chrome, enter your passphrase. Then ⋮ menu → <strong>Install app</strong> (or Add to Home screen).</span></p>
          <p className="flex gap-2"><Share size={16} className="mt-0.5 shrink-0" /><span><strong className="text-slate-900 dark:text-white">iPhone:</strong> scan and open in Safari. Ledger shows how to add it to your Home Screen first, then link it from there.</span></p>
          <p className="text-xs text-slate-500 dark:text-slate-400">The code contains your repo name and token but not your passphrase. Don’t share it with anyone else.</p>
          <Button size="sm" icon={Copy} onClick={copy}>Copy link instead</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Earlier synced versions (GitHub keeps every one). */
function HistoryModal({ open, onClose }) {
  const s = useSync();
  const toast = useToast();
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(null);
  useEffect(() => {
    if (!open) return;
    setList(null); setErr('');
    s.versions().then(setList).catch((e) => setErr(e.message));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Modal open={open} onClose={onClose} title="Version history" subtitle="Every sync is saved. Restoring makes that version current on all your devices." size="md">
        {err && <p className="text-sm text-red-600">{err}</p>}
        {!list && !err && <p className="text-sm text-slate-500">Loading…</p>}
        {list && (
          <ul className="divide-y divide-slate-200 dark:divide-white/[0.08]">
            {list.map((v, i) => (
              <li key={v.ref} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="text-slate-900 dark:text-white">{when(v.date)}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{v.message}{i === 0 ? ' · current' : ''}</div>
                </div>
                {i > 0 && <Button size="xs" onClick={() => setConfirm(v)}>Restore</Button>}
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title="Restore this version?" confirmLabel="Restore" danger={false}
        onConfirm={async () => { try { await s.restoreVersion(confirm.ref); onClose(); } catch (e) { toast(e.message, { tone: 'error' }); } }}>
        <p>Your data on every device goes back to how it was on <strong>{confirm && when(confirm.date)}</strong>. Today’s version stays in the history, so you can undo this.</p>
      </ConfirmDialog>
    </>
  );
}

/** Settings → Sync across devices. */
export function SyncSettings() {
  const s = useSync();
  const now = useNow();
  const [linkOpen, setLinkOpen] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  if (!s) return null;
  if (!s.configured) {
    return (
      <>
        <p className="text-sm text-slate-600 dark:text-slate-400">Use Ledger on your phone and computer with the same data. Changes on one show up on the other within seconds. Everything is encrypted with your passphrase and stored in a private GitHub repo of yours.</p>
        <Button variant="primary" icon={RefreshCw} onClick={() => openSetup('setup')}>Set up sync…</Button>
      </>
    );
  }
  const good = ['synced', 'syncing', 'checking'].includes(s.state);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
        {good ? <Cloud size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" /> : s.state === 'offline' ? <CloudOff size={18} className="shrink-0 text-slate-400" /> : <TriangleAlert size={18} className="shrink-0 text-amber-600" />}
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate font-medium text-slate-900 dark:text-white">{s.repo}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{good ? (s.state === 'synced' ? `Synced ${ago(s.lastSyncAt, now)} · this ${s.device}` : 'Syncing…') : s.error}</p>
        </div>
        {s.state === 'locked' && <Button size="sm" variant="primary" onClick={() => openSetup('unlock')}>Unlock</Button>}
        {s.code === 'auth' && <Button size="sm" variant="primary" onClick={() => openSetup('token')}>New token</Button>}
        {s.state === 'choose' && <Button size="sm" variant="primary" onClick={() => window.dispatchEvent(new Event('ledger:sync-choice'))}>Choose</Button>}
        {s.state !== 'locked' && <Button size="sm" icon={RefreshCw} onClick={s.syncNow}>Sync now</Button>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={QrCode} onClick={() => setLinkOpen(true)}>Link a device</Button>
        <Button size="sm" icon={History} onClick={() => setHistOpen(true)} disabled={s.state === 'locked'}>Version history</Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirmOff(true)}>Turn off on this device</Button>
      </div>
      <LinkModal open={linkOpen} onClose={() => setLinkOpen(false)} />
      {histOpen && <HistoryModal open={histOpen} onClose={() => setHistOpen(false)} />}
      <ConfirmDialog open={confirmOff} onClose={() => setConfirmOff(false)} onConfirm={s.disconnect} title="Turn off sync on this device?" confirmLabel="Turn off" danger={false}>
        <p>This device keeps its data but stops syncing. Your other devices and the GitHub repo aren’t affected.</p>
      </ConfirmDialog>
    </>
  );
}

/** App-level dialogs: setup/unlock, first-link choice, iPhone install guidance. */
export function SyncDialogs() {
  const s = useSync();
  const { data } = useStore();
  const toast = useToast();
  const [mode, setMode] = useState(null);
  const [choiceHidden, setChoiceHidden] = useState(false);
  useEffect(() => {
    const open = (e) => setMode(e.detail || 'setup');
    const showChoice = () => setChoiceHidden(false);
    window.addEventListener('ledger:sync-setup', open);
    window.addEventListener('ledger:sync-choice', showChoice);
    return () => { window.removeEventListener('ledger:sync-setup', open); window.removeEventListener('ledger:sync-choice', showChoice); };
  }, []);
  useEffect(() => { setChoiceHidden(false); }, [s?.choice]);
  const invite = s?.invite;
  const iosNeedsInstall = invite && isIOS() && !isStandalone();
  useEffect(() => { if (invite && !iosNeedsInstall) setMode('setup'); }, [invite, iosNeedsInstall]);
  if (!s) return null;
  const opt = 'flex w-full flex-col items-start rounded-xl border border-slate-200 p-3.5 text-left transition-colors hover:border-slate-400 hover:bg-slate-50 dark:border-white/10 dark:hover:border-white/25 dark:hover:bg-white/[0.04]';
  const inviteLink = invite ? `${appUrl()}#/link?${new URLSearchParams({ r: invite.repo, t: invite.token })}` : '';
  return (
    <>
      <SetupModal open={!!mode && !iosNeedsInstall} mode={mode || 'setup'} onClose={() => setMode(null)} />

      <Modal open={!!iosNeedsInstall} onClose={s.clearInvite} title="Add Ledger to your Home Screen" size="sm"
        subtitle="On iPhone, the Home Screen app keeps its own storage, so link it from there.">
        <Steps>
          <li>Tap <strong>Copy link</strong> below.</li>
          <li>Tap the <Share size={14} className="inline -translate-y-px" /> <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.</li>
          <li>Open <strong>Ledger</strong> from your Home Screen, go to <strong>Settings → Sync → Set up sync</strong>, and paste the link.</li>
        </Steps>
        <div className="mt-4 flex gap-2">
          <Button variant="primary" icon={Copy} onClick={async () => { try { await navigator.clipboard.writeText(inviteLink); toast('Link copied'); } catch { toast('Couldn’t copy', { tone: 'error' }); } }}>Copy link</Button>
          <Button variant="ghost" onClick={s.clearInvite}>Close</Button>
        </div>
      </Modal>

      {s.choice && (
        <Modal open={!choiceHidden} onClose={() => setChoiceHidden(true)} title="This device already has data" size="sm"
          subtitle={`Your synced data (${s.repo}) and this device are different. Which should every device use?`}>
          <div className="space-y-2">
            <button type="button" className={opt} onClick={() => s.resolveChoice('remote')}>
              <span className="text-sm font-medium text-slate-900 dark:text-white">Use the synced data</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{dataSummary(s.choice.remoteData)} · replaces what’s on this device</span>
            </button>
            <button type="button" className={opt} onClick={() => s.resolveChoice('merge')}>
              <span className="text-sm font-medium text-slate-900 dark:text-white">Merge both</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Keeps everything from each; identical entries aren’t doubled</span>
            </button>
            <button type="button" className={opt} onClick={() => s.resolveChoice('local')}>
              <span className="text-sm font-medium text-slate-900 dark:text-white">Use this device’s data</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">{dataSummary(data)} · replaces the synced data</span>
            </button>
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">GitHub keeps every earlier version, so you can undo this from Version history.</p>
        </Modal>
      )}
    </>
  );
}
