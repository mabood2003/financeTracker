/**
 * Three-way merge used by device sync.
 *
 * base   = the data both devices agreed on at the last sync
 * local  = this device now
 * remote = the synced copy now
 *
 * Per record (by id): whichever side changed since base wins. If both changed the same record,
 * this device's version wins. If one side deleted a record the other side edited, the edit is
 * kept, so a merge never silently drops something you changed.
 */

export const COLLECTIONS = ['categories', 'accounts', 'transactions', 'recurring', 'goals', 'netWorth', 'rules'];
/** Per-device preferences that are never synced. */
export const LOCAL_SETTINGS = ['theme'];

/** Key-order-independent JSON for comparing values. */
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
const same = (a, b) => stable(a) === stable(b);

/** The part of the data that is synced (drops per-device settings). */
export function syncable(data) {
  const settings = { ...(data.settings || {}) };
  for (const k of LOCAL_SETTINGS) delete settings[k];
  return { ...data, settings };
}

function pick(b, l, r) {
  if (same(l, r)) return l;
  if (same(l, b)) return r; // only remote changed (or deleted)
  if (same(r, b)) return l; // only local changed (or deleted)
  if (l === undefined) return r; // local deleted, remote edited: keep the edit
  if (r === undefined) return l; // remote deleted, local edited: keep the edit
  return l; // both edited: this device wins
}

function mergeList(baseList = [], localList = [], remoteList = []) {
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const B = byId(baseList), L = byId(localList), R = byId(remoteList);
  const out = [];
  const seen = new Set();
  // Keep this device's order, then add records that only exist remotely where they sit in the remote list.
  for (const x of localList) {
    seen.add(x.id);
    const v = pick(B.get(x.id), x, R.get(x.id));
    if (v !== undefined) out.push(v);
  }
  remoteList.forEach((x, i) => {
    if (seen.has(x.id)) return;
    seen.add(x.id);
    const v = pick(B.get(x.id), undefined, x);
    if (v === undefined) return;
    // Insert after the remote predecessor if we have it, else at the same relative spot.
    const prev = remoteList[i - 1];
    const at = prev ? out.findIndex((y) => y.id === prev.id) : -1;
    if (at >= 0) out.splice(at + 1, 0, v); else if (i === 0) out.unshift(v); else out.push(v);
  });
  return out;
}

function mergeObject(b = {}, l = {}, r = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const v = pick(b?.[k], l?.[k], r?.[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Returns the merged data. `local` keeps its per-device settings. */
export function merge3(base, local, remote) {
  const b = base ? syncable(base) : {};
  const l = syncable(local);
  const r = syncable(remote);
  const out = { ...local };
  // With no shared history (first link of two devices that both have data) this is a union of both.
  for (const c of COLLECTIONS) out[c] = mergeList(base ? b[c] : [], l[c] || [], r[c] || []);
  // Without history, the synced settings win (a new device takes on your existing setup).
  out.settings = mergeObject(base ? b.settings : l.settings, l.settings, r.settings);
  for (const k of LOCAL_SETTINGS) if (local.settings && k in local.settings) out.settings[k] = local.settings[k];
  out.netWorthGoal = base ? pick(b.netWorthGoal, l.netWorthGoal ?? null, r.netWorthGoal ?? null) ?? null : (l.netWorthGoal ?? r.netWorthGoal ?? null);
  return out;
}

/** Short description of what a merge brought in, for a toast. */
export function describeIncoming(before, after) {
  const n = (d) => d.transactions?.length || 0;
  const added = n(after) - n(before);
  const changed = COLLECTIONS.some((c) => !same(before[c], after[c])) || !same(syncable(before).settings, syncable(after).settings) || !same(before.netWorthGoal, after.netWorthGoal);
  if (!changed) return null;
  if (added > 0) return `${added} new transaction${added === 1 ? '' : 's'} from your other device`;
  return 'Updated with changes from your other device';
}
