import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeData, useStore } from './store.jsx';
import { idbGet, idbSet, isBlank } from './autosave.jsx';
import { describeIncoming, merge3, stable, syncable } from './merge.js';
import { KDF_ITERATIONS, decryptJson, deriveKey, encryptJson, randomBytes, toB64 } from './crypto.js';
import { checkRepo, getFile, listVersions, putFile } from './github.js';
import { useToast } from '../components/ui.jsx';

/**
 * Sync between devices through one encrypted file in a private GitHub repo.
 *
 * Each device keeps working offline from its own storage. A sync downloads the file, merges it
 * with this device's changes (three-way, against the last version both agreed on), and uploads
 * the result. Uploads are conditional on the version we read, so two devices can never
 * overwrite each other: the loser re-reads, re-merges and tries again.
 */

const CFG_KEY = 'ledger.sync'; // { repo, token, salt, iterations, sha, device, lastSyncAt }
const BASE_KEY = 'ledger.sync.base'; // the synced data as of the last successful sync
const KEY_ID = 'syncKey'; // non-extractable AES key in IndexedDB
const POLL_MS = 30000;
const PUSH_DELAY = 2500;

/** Where the app is published (GitHub Pages). Used for the link-a-device QR code. */
export const PUBLISHED_URL = 'https://mabood2003.github.io/financeTracker/';
export const appUrl = () => (location.protocol === 'https:' ? location.origin + location.pathname : PUBLISHED_URL);
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const deviceName = () => (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? 'phone' : 'computer');

const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const writeJSON = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };

export function cleanRepo(s) {
  return String(s || '').trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
}
/** Parse a link-a-device URL (…#/link?r=owner/repo&t=token). */
export function parseInvite(text) {
  const m = String(text || '').match(/[#?&]\/?link\?(.*)$/) || String(text || '').match(/#\/link\?(.*)$/);
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const repo = cleanRepo(q.get('r'));
  const token = (q.get('t') || '').trim();
  return repo && token ? { repo, token } : null;
}

const SyncContext = createContext(null);

export function SyncProvider({ children }) {
  const { data, actions } = useStore();
  const toast = useToast();
  const [cfg, setCfg] = useState(() => readJSON(CFG_KEY));
  const cfgRef = useRef(cfg);
  const keyRef = useRef(null);
  const baseStable = useRef(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [status, setStatus] = useState({ state: cfg ? 'checking' : 'off', lastSyncAt: cfg?.lastSyncAt || null, error: null, code: null });
  const statusRef = useRef(status);
  statusRef.current = status;
  const [choice, setChoice] = useState(null); // first link of two devices that both have data
  const [invite, setInvite] = useState(null);
  const running = useRef(null);
  const again = useRef(false);
  const patch = useCallback((p) => setStatus((s) => ({ ...s, ...p })), []);

  const saveCfg = useCallback((next) => {
    cfgRef.current = next;
    writeJSON(CFG_KEY, next);
    setCfg(next);
  }, []);
  const setBase = useCallback((syncData, sha) => {
    writeJSON(BASE_KEY, syncData);
    baseStable.current = syncData ? stable(syncData) : null;
    saveCfg({ ...cfgRef.current, sha, lastSyncAt: new Date().toISOString() });
  }, [saveCfg]);

  const lock = useCallback(async (message) => {
    keyRef.current = null;
    await idbSet(KEY_ID, undefined).catch(() => {});
    patch({ state: 'locked', error: message, code: 'locked' });
  }, [patch]);

  const push = async (syncData, sha) => {
    const c = cfgRef.current;
    const enc = await encryptJson(keyRef.current, syncData);
    const file = { app: 'ledger-sync', format: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: c.iterations, salt: c.salt }, ...enc, savedAt: new Date().toISOString(), device: c.device };
    try {
      return await putFile(c, file, sha, `Sync from ${c.device}`);
    } catch (e) {
      if (e.code === 'conflict') return null; // someone else wrote first: re-read and merge
      throw e;
    }
  };

  /** Bring remote data into this device, merged with whatever is on screen right now. */
  const applyRemote = (remoteData) => {
    const base = readJSON(BASE_KEY);
    const local = dataRef.current;
    const merged = base
      ? merge3(base, local, remoteData)
      : isBlank(local)
        ? { ...remoteData, settings: { ...remoteData.settings, theme: local.settings.theme } }
        : merge3(null, local, remoteData);
    const msg = describeIncoming(local, merged);
    const next = normalizeData(merged);
    if (stable(syncable(next)) !== stable(syncable(local))) {
      actions.replaceAll(next);
      dataRef.current = next;
    }
    return { merged: syncable(next), msg };
  };

  /** One sync pass. Returns 'same' | 'pushed' | 'pulled' | 'choose' | 'locked'. */
  const runOnce = async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const c = cfgRef.current;
      if (!c || !keyRef.current) return 'locked';
      const remote = await getFile(c);
      const base = readJSON(BASE_KEY);
      const local = syncable(dataRef.current);

      if (!remote) {
        const sha = await push(local, null);
        if (!sha) continue;
        setBase(local, sha);
        return 'pushed';
      }
      if (remote.file?.kdf?.salt && remote.file.kdf.salt !== c.salt) {
        await lock('Your passphrase was changed on another device. Enter the new one to keep syncing.');
        return 'locked';
      }
      if (base && remote.sha === c.sha) {
        if (stable(local) === stable(base)) { saveCfg({ ...c, lastSyncAt: new Date().toISOString() }); return 'same'; }
        const sha = await push(local, remote.sha);
        if (!sha) continue;
        setBase(local, sha);
        return 'pushed';
      }
      let remoteData;
      try {
        remoteData = normalizeData(await decryptJson(keyRef.current, remote.file));
      } catch (e) {
        if (e.code === 'bad-passphrase') { await lock('This device’s passphrase no longer unlocks your synced data. Enter it again.'); return 'locked'; }
        throw e;
      }
      const remoteSync = syncable(remoteData);
      if (!base && !isBlank(dataRef.current) && !isBlank(remoteData) && stable(remoteSync) !== stable(local)) {
        setChoice({ remoteData, sha: remote.sha });
        patch({ state: 'choose', error: null, code: null });
        return 'choose';
      }
      const { merged, msg } = applyRemote(remoteData);
      if (stable(merged) !== stable(remoteSync)) {
        const sha = await push(merged, remote.sha);
        if (!sha) {
          // Lost a race: what we merged against becomes the base, then go again.
          writeJSON(BASE_KEY, remoteSync);
          baseStable.current = stable(remoteSync);
          saveCfg({ ...cfgRef.current, sha: remote.sha });
          continue;
        }
        setBase(merged, sha);
      } else {
        setBase(remoteSync, remote.sha);
      }
      if (msg) toast(msg);
      return 'pulled';
    }
    throw new Error('Couldn’t sync because the data kept changing. It will try again shortly.');
  };
  const runOnceRef = useRef(runOnce);
  runOnceRef.current = runOnce;

  const handleError = useCallback((e) => {
    const c = e?.code;
    if (c === 'offline' || c === 'rate' || c === 'server') patch({ state: 'offline', error: e.message, code: c });
    else if (c === 'auth') patch({ state: 'error', code: c, error: 'GitHub no longer accepts this device’s token (it may have expired). Enter a new one.' });
    else if (c === 'not-found') patch({ state: 'error', code: c, error: 'Can’t reach your sync repo. It may have been renamed or deleted, or the token lost access to it.' });
    else if (c === 'forbidden') patch({ state: 'error', code: c, error: 'The token isn’t allowed to write to the repo. Give it Contents: Read and write.' });
    else patch({ state: 'error', code: c || 'other', error: e?.message || 'Sync failed.' });
  }, [patch]);

  /** Run a sync now (coalesces with one already in progress). */
  const sync = useCallback(() => {
    if (!cfgRef.current || !keyRef.current) return Promise.resolve();
    if (running.current) { again.current = true; return running.current; }
    patch({ state: 'syncing' });
    running.current = (async () => {
      try {
        let r;
        do { again.current = false; r = await runOnceRef.current(); } while (again.current && r !== 'choose' && r !== 'locked');
        if (r !== 'choose' && r !== 'locked') patch({ state: 'synced', lastSyncAt: cfgRef.current?.lastSyncAt, error: null, code: null });
      } catch (e) {
        handleError(e);
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [patch, handleError]);

  // Start: unlock with the stored key, pick up a link-a-device invite from the URL.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const inv = parseInvite(window.location.hash);
    if (inv) {
      setInvite(inv);
      try { history.replaceState(null, '', window.location.pathname + window.location.search + '#/'); } catch { /* ignore */ }
    }
    if (!cfgRef.current) return;
    const base = readJSON(BASE_KEY);
    baseStable.current = base ? stable(base) : null;
    (async () => {
      let key = null;
      try { key = await idbGet(KEY_ID); } catch { /* IndexedDB unavailable */ }
      if (!key) { patch({ state: 'locked', code: 'locked', error: 'Enter your passphrase to keep syncing on this device.' }); return; }
      keyRef.current = key;
      sync();
    })();
  }, [patch, sync]);

  // Upload a little after each change.
  useEffect(() => {
    if (!cfgRef.current || !keyRef.current || statusRef.current.state === 'choose') return undefined;
    if (baseStable.current && stable(syncable(data)) === baseStable.current) return undefined;
    const t = setTimeout(sync, PUSH_DELAY);
    return () => clearTimeout(t);
  }, [data, sync]);

  // Check for changes from other devices while open, when coming back to the app, and when back online.
  useEffect(() => {
    const ok = () => cfgRef.current && keyRef.current && !['choose', 'locked'].includes(statusRef.current.state) && statusRef.current.code !== 'auth';
    const tick = () => { if (ok() && document.visibilityState === 'visible') sync(); };
    const onVis = () => { if (ok()) sync(); };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis); };
  }, [sync]);

  /**
   * Set up sync, unlock it again, or update the token. Returns { needsConfirm: true } when the repo
   * has no data yet and the passphrase should be typed twice.
   */
  const connect = useCallback(async ({ repo, token, passphrase, confirm }) => {
    const c0 = { repo: cleanRepo(repo), token: String(token || '').trim() };
    if (!/^[\w.-]+\/[\w.-]+$/.test(c0.repo)) throw new Error('Enter the repo as owner/name, for example mabood2003/ledger-data.');
    if (!c0.token) throw new Error('Paste your GitHub token.');
    if (!passphrase) throw new Error('Enter your passphrase.');
    const info = await checkRepo(c0);
    if (!info.private) throw new Error(`“${c0.repo}” is public. Make it private first (on GitHub: the repo’s Settings → General → Danger Zone → Change visibility), then try again.`);
    if (!info.canWrite) throw new Error('This token can read the repo but not change it. Edit the token on GitHub and set Contents to “Read and write”.');
    const remote = await getFile(c0);
    let salt, iterations;
    if (remote) {
      salt = remote.file?.kdf?.salt;
      iterations = remote.file?.kdf?.iterations || KDF_ITERATIONS;
      if (!salt) throw new Error(`The repo already has a ${'ledger.enc.json'} that Ledger can’t read. Use an empty repo.`);
    } else {
      if (confirm === undefined) return { needsConfirm: true };
      if (passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
      if (confirm !== passphrase) throw new Error('The two passphrases don’t match.');
      salt = toB64(randomBytes(16));
      iterations = KDF_ITERATIONS;
    }
    const key = await deriveKey(passphrase, salt, iterations);
    if (remote) {
      try { await decryptJson(key, remote.file); } catch (e) {
        if (e.code === 'bad-passphrase') throw new Error('That passphrase doesn’t unlock the data already synced in this repo.');
        throw e;
      }
    }
    await idbSet(KEY_ID, key).catch(() => {});
    keyRef.current = key;
    const prev = cfgRef.current;
    const sameRepo = prev && prev.repo.toLowerCase() === c0.repo.toLowerCase();
    if (!sameRepo) { writeJSON(BASE_KEY, null); baseStable.current = null; }
    saveCfg({ ...c0, salt, iterations, sha: sameRepo ? prev.sha : null, device: deviceName(), lastSyncAt: sameRepo ? prev.lastSyncAt : null });
    setChoice(null);
    setInvite(null);
    await sync();
    return { ok: true, existing: !!remote };
  }, [saveCfg, sync]);

  const disconnect = useCallback(async () => {
    keyRef.current = null;
    writeJSON(CFG_KEY, null);
    writeJSON(BASE_KEY, null);
    baseStable.current = null;
    cfgRef.current = null;
    setCfg(null);
    setChoice(null);
    await idbSet(KEY_ID, undefined).catch(() => {});
    patch({ state: 'off', error: null, code: null, lastSyncAt: null });
  }, [patch]);

  /** First link where both sides have data: 'remote' | 'merge' | 'local'. Nothing is lost: GitHub keeps every version. */
  const resolveChoice = useCallback(async (kind) => {
    if (!choice) return;
    const { remoteData, sha } = choice;
    const remoteSync = syncable(remoteData);
    if (kind === 'remote') {
      const next = normalizeData({ ...remoteData, settings: { ...remoteData.settings, theme: dataRef.current.settings.theme } });
      actions.replaceAll(next);
      dataRef.current = next;
    } else if (kind === 'merge') {
      const next = normalizeData(merge3(null, dataRef.current, remoteData));
      actions.replaceAll(next);
      dataRef.current = next;
    }
    // With the synced copy as the base, a 'merge' or 'local' result uploads as an ordinary change.
    writeJSON(BASE_KEY, remoteSync);
    baseStable.current = stable(remoteSync);
    saveCfg({ ...cfgRef.current, sha });
    setChoice(null);
    patch({ state: 'syncing' });
    await sync();
    toast(kind === 'remote' ? 'This device now has your synced data' : kind === 'merge' ? 'Merged and synced' : 'Synced this device’s data');
  }, [choice, actions, saveCfg, patch, sync, toast]);

  const versions = useCallback(() => listVersions(cfgRef.current).catch((e) => { handleError(e); throw e; }), [handleError]);

  /** Load an earlier version. It becomes the current data and syncs to your other devices. */
  const restoreVersion = useCallback(async (ref) => {
    const r = await getFile(cfgRef.current, ref);
    if (!r) throw new Error('That version couldn’t be found.');
    let old;
    try { old = normalizeData(await decryptJson(keyRef.current, r.file)); } catch (e) {
      if (e.code === 'bad-passphrase') throw new Error('That version was saved with a different passphrase.');
      throw e;
    }
    actions.replaceAll({ ...old, settings: { ...old.settings, theme: dataRef.current.settings.theme } });
    toast('Earlier version restored. Syncing it to your other devices.');
  }, [actions, toast]);

  const value = useMemo(() => ({
    ...status,
    configured: !!cfg,
    repo: cfg?.repo || null,
    device: cfg?.device || null,
    token: cfg?.token || null,
    choice,
    invite,
    clearInvite: () => setInvite(null),
    connect,
    disconnect,
    syncNow: sync,
    resolveChoice,
    versions,
    restoreVersion,
    inviteUrl: cfg ? `${appUrl()}#/link?${new URLSearchParams({ r: cfg.repo, t: cfg.token })}` : null,
  }), [status, cfg, choice, invite, connect, disconnect, sync, resolveChoice, versions, restoreVersion]);

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync() {
  return useContext(SyncContext);
}
