import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeData, useStore } from './store.jsx';
import { toISO } from './dates.js';
import { useToast } from '../components/ui.jsx';

/**
 * Auto-save to a folder on disk (File System Access API, Chrome/Edge).
 *
 * Browser storage can be wiped by the browser itself (privacy settings, "clear browsing data"),
 * so the folder is the durable copy:
 *   <folder>/ledger.json                    always the latest data
 *   <folder>/backups/ledger-YYYY-MM-DD.json  one per day (the day's last state), last 30 kept
 *   <folder>/backups/ledger-<reason>-<time>.json  safety copies made before anything is replaced
 *
 * Nothing in the folder is ever overwritten with less data without a copy being kept first.
 */

const FILE = 'ledger.json';
const BACKUP_DIR = 'backups';
const KEEP_DAILY = 30;
/** Timestamp of this browser's last successful write, to tell "file unchanged since we wrote it" from "file changed elsewhere". */
const SYNC_KEY = 'ledger.v1.sync';

export const fileSaveSupported = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

// ---------- IndexedDB: remember the chosen folder between visits ----------
function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('ledger', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function idbGet(key) {
  const db = await idbOpen();
  try {
    return await new Promise((resolve, reject) => {
      const q = db.transaction('kv').objectStore('kv').get(key);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
  } finally { db.close(); }
}
export async function idbSet(key, value) {
  const db = await idbOpen();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      if (value === undefined) tx.objectStore('kv').delete(key); else tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// ---------- File helpers ----------
async function readSaveFile(dir) {
  let text;
  try {
    text = await (await (await dir.getFileHandle(FILE)).getFile()).text();
  } catch (e) {
    if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null;
    throw e;
  }
  try {
    const data = JSON.parse(text);
    return { text, data: data && typeof data === 'object' && Array.isArray(data.transactions) ? data : null };
  } catch {
    return { text, data: null };
  }
}

async function writeText(dir, path, text) {
  const parts = path.split('/');
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
  const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
  const w = await fh.createWritable(); // writes to a temp file; the swap on close() is atomic
  await w.write(text);
  await w.close();
}

async function pruneDailyBackups(dir) {
  let bd;
  try { bd = await dir.getDirectoryHandle(BACKUP_DIR); } catch { return; }
  const daily = [];
  for await (const [name, h] of bd.entries()) if (h.kind === 'file' && /^ledger-\d{4}-\d{2}-\d{2}\.json$/.test(name)) daily.push(name);
  daily.sort();
  for (const name of daily.slice(0, -KEEP_DAILY)) await bd.removeEntry(name).catch(() => {});
}

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${toISO(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const serialize = (data, savedAt) => JSON.stringify({ app: 'ledger', savedAt, ...data }, null, 2);
const bodyOf = (file) => { const { app, savedAt, exportedAt, ...rest } = file; return rest; }; // eslint-disable-line no-unused-vars

/** Key-order-independent JSON, so the same data from another browser compares equal. */
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** True when there's nothing of the user's own in the data (a fresh start). */
export function isBlank(d) {
  return !d.transactions?.length && !d.recurring?.length && !d.goals?.length && !d.netWorth?.length && !d.netWorthGoal
    && !d.rules?.length && !(d.accounts || []).some((a) => !a.placeholder) && !(d.categories || []).some((c) => Number(c.budget) > 0);
}

export function dataSummary(d) {
  const accounts = (d.accounts || []).filter((a) => !a.placeholder && !a.archived).length;
  const tx = d.transactions?.length || 0;
  return `${tx} transaction${tx === 1 ? '' : 's'}, ${accounts} account${accounts === 1 ? '' : 's'}`;
}

const readSyncMeta = () => { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch { return null; } };

// ---------- Provider ----------
const AutoSaveContext = createContext(null);

export function AutoSaveProvider({ children }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const [status, setStatus] = useState({ state: fileSaveSupported ? 'checking' : 'unsupported', folder: null, lastSavedAt: null, error: null });
  const [conflict, setConflict] = useState(null); // { dir, file } when browser and folder disagree
  const dirRef = useRef(null);
  const activeRef = useRef(false); // writes only happen once the folder has been checked
  const lastWritten = useRef(null);
  const queue = useRef(Promise.resolve());
  const pruned = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const patch = useCallback((p) => setStatus((s) => ({ ...s, ...p })), []);

  const fail = useCallback((e) => {
    if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') {
      activeRef.current = false;
      patch({ state: 'paused', error: null });
    } else if (e?.name === 'NotFoundError') {
      activeRef.current = false;
      patch({ state: 'error', error: 'The save folder was moved or deleted. Choose it again.' });
    } else {
      patch({ state: 'error', error: e?.message || 'Could not write to the save folder.' });
    }
  }, [patch]);

  const writeNow = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const dir = dirRef.current;
      if (!dir || !activeRef.current) return;
      const current = dataRef.current;
      const key = stable(current);
      if (key === lastWritten.current) return;
      patch({ state: 'saving' });
      try {
        // Never let a blank state silently replace real data in the folder.
        if (isBlank(current)) {
          const existing = await readSaveFile(dir);
          if (existing?.data && !isBlank(bodyOf(existing.data))) await writeText(dir, `${BACKUP_DIR}/ledger-before-clear-${stamp()}.json`, existing.text);
        }
        const savedAt = new Date().toISOString();
        const text = serialize(current, savedAt);
        await writeText(dir, FILE, text);
        await writeText(dir, `${BACKUP_DIR}/ledger-${toISO(new Date())}.json`, text);
        lastWritten.current = key;
        try { localStorage.setItem(SYNC_KEY, JSON.stringify({ lastSavedAt: savedAt })); } catch { /* ignore */ }
        patch({ state: 'saved', lastSavedAt: savedAt, error: null });
        if (!pruned.current) { pruned.current = true; pruneDailyBackups(dir).catch(() => {}); }
      } catch (e) {
        fail(e);
      }
    });
    return queue.current;
  }, [patch, fail]);

  const activate = useCallback((dir, { write = true } = {}) => {
    dirRef.current = dir;
    activeRef.current = true;
    patch({ folder: dir.name, error: null, state: write ? 'saving' : 'saved' });
    if (write) writeNow();
  }, [patch, writeNow]);

  /** Compare the folder's file with this browser's data and decide what to do. */
  const reconcile = useCallback(async (dir, { restoring = false } = {}) => {
    dirRef.current = dir;
    activeRef.current = false;
    patch({ state: 'checking', folder: dir.name, error: null });
    const file = await readSaveFile(dir);
    const local = dataRef.current;

    if (!file) {
      if (restoring) {
        patch({ state: 'off', folder: null });
        dirRef.current = null;
        toast(`No ${FILE} in “${dir.name}”. Pick the folder that contains it.`, { tone: 'error', duration: 8000 });
        return false;
      }
      await idbSet('saveFolder', { handle: dir });
      activate(dir);
      return true;
    }
    await idbSet('saveFolder', { handle: dir });
    if (!file.data) {
      // Unreadable: keep the bytes, then carry on with this browser's data.
      await writeText(dir, `${BACKUP_DIR}/ledger-unreadable-${stamp()}.json`, file.text);
      activate(dir);
      return true;
    }
    const fileBody = bodyOf(file.data);
    if (stable(normalizeData(fileBody)) === stable(local)) {
      lastWritten.current = stable(local);
      activate(dir, { write: false });
      patch({ lastSavedAt: file.data.savedAt || null });
      return true;
    }
    if (isBlank(local)) {
      actions.replaceAll(fileBody);
      activate(dir, { write: false }); // the data change triggers the write
      toast(`Restored ${dataSummary(fileBody)} from your save folder`);
      return true;
    }
    const meta = readSyncMeta();
    if (isBlank(fileBody) || (meta?.lastSavedAt && meta.lastSavedAt === file.data.savedAt)) {
      // The folder holds nothing, or exactly what this browser last wrote: this browser is newer.
      activate(dir);
      return true;
    }
    setConflict({ dir, file: file.data, text: file.text });
    patch({ state: 'conflict' });
    return 'conflict';
  }, [actions, activate, patch, toast]);

  // On load: reconnect to the remembered folder (once).
  const started = useRef(false);
  useEffect(() => {
    if (!fileSaveSupported || started.current) return undefined;
    started.current = true;
    navigator.storage?.persist?.().catch(() => {});
    (async () => {
      let rec = null;
      try { rec = await idbGet('saveFolder'); } catch { /* IndexedDB unavailable */ }
      if (!rec?.handle) { patch({ state: 'off' }); return; }
      dirRef.current = rec.handle;
      let perm = 'prompt';
      try { perm = await rec.handle.queryPermission({ mode: 'readwrite' }); } catch { /* treat as prompt */ }
      if (perm === 'granted') await reconcile(rec.handle).catch(fail);
      else patch({ state: 'paused', folder: rec.handle.name });
    })();
  }, [reconcile, fail, patch]);

  // Debounced write after every change, and right away when the tab is hidden or closed.
  useEffect(() => {
    if (!activeRef.current) return undefined;
    const t = setTimeout(writeNow, 800);
    return () => clearTimeout(t);
  }, [data, writeNow]);
  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden' && activeRef.current) writeNow(); };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', flush); window.removeEventListener('pagehide', flush); };
  }, [writeNow]);

  const pick = useCallback(async (restoring) => {
    let dir;
    try {
      dir = await window.showDirectoryPicker({ id: 'ledger-save', mode: 'readwrite', startIn: 'documents' });
    } catch (e) {
      if (e?.name !== 'AbortError') toast(`Couldn't use that folder: ${e.message}`, { tone: 'error', duration: 8000 });
      return false;
    }
    pruned.current = false;
    lastWritten.current = null;
    try {
      const ok = await reconcile(dir, { restoring });
      if (ok === true && !restoring) toast(`Auto-saving to “${dir.name}”`);
      return ok;
    } catch (e) { fail(e); return false; }
  }, [reconcile, fail, toast]);

  const value = useMemo(() => ({
    ...status,
    supported: fileSaveSupported,
    conflict,
    connect: () => pick(false),
    restore: () => pick(true),
    /** Re-grant access after a browser restart. Must run from a click. */
    resume: async () => {
      const dir = dirRef.current;
      if (!dir) return pick(false);
      try {
        const perm = await dir.requestPermission({ mode: 'readwrite' });
        if (perm !== 'granted') { patch({ state: 'paused' }); return false; }
        lastWritten.current = null;
        return await reconcile(dir);
      } catch (e) { fail(e); return false; }
    },
    disconnect: async () => {
      activeRef.current = false;
      dirRef.current = null;
      setConflict(null);
      await idbSet('saveFolder', undefined).catch(() => {});
      patch({ state: 'off', folder: null, lastSavedAt: null, error: null });
    },
    /** choice: 'file' | 'browser' | 'merge'. A copy of whatever gets replaced is kept in backups/. */
    resolveConflict: async (choice) => {
      if (!conflict) return;
      const { dir, file, text } = conflict;
      try {
        if (choice === 'browser') {
          await writeText(dir, `${BACKUP_DIR}/ledger-replaced-${stamp()}.json`, text);
          setConflict(null);
          activate(dir);
        } else {
          await writeText(dir, `${BACKUP_DIR}/ledger-browser-copy-${stamp()}.json`, serialize(dataRef.current, new Date().toISOString()));
          if (choice === 'merge') await writeText(dir, `${BACKUP_DIR}/ledger-replaced-${stamp()}.json`, text);
          setConflict(null);
          if (choice === 'file') actions.replaceAll(bodyOf(file)); else actions.mergeData(bodyOf(file));
          lastWritten.current = null;
          activate(dir, { write: false });
        }
        toast(choice === 'file' ? 'Loaded the data from your save folder' : choice === 'merge' ? 'Merged both copies' : 'Kept this browser’s data and saved it to the folder');
      } catch (e) { fail(e); }
    },
  }), [status, conflict, pick, patch, reconcile, fail, activate, actions, toast]);

  return <AutoSaveContext.Provider value={value}>{children}</AutoSaveContext.Provider>;
}

export function useAutoSave() {
  return useContext(AutoSaveContext);
}
