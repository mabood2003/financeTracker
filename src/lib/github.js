/**
 * The few GitHub REST calls sync needs. Requests go straight from this device to api.github.com
 * with a fine-grained token that can only read/write one private repo.
 */

export const SYNC_PATH = 'ledger.enc.json';
const api = () => (typeof window !== 'undefined' && window.__LEDGER_GH_API) || 'https://api.github.com';

async function gh(cfg, path, opts = {}) {
  let res;
  try {
    res = await fetch(`${api()}/repos/${cfg.repo}${path}`, {
      ...opts,
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch {
    const err = new Error('You’re offline. Changes will sync when you’re back online.');
    err.code = 'offline';
    throw err;
  }
  if (res.ok) return res.status === 204 ? null : res.json();
  const body = await res.json().catch(() => ({}));
  const msg = String(body.message || '');
  const err = new Error(msg || `GitHub error ${res.status}`);
  err.status = res.status;
  err.code = res.status === 401 ? 'auth'
    : res.status === 404 ? (/empty/i.test(msg) ? 'empty' : 'not-found')
    : res.status === 403 && /rate limit/i.test(msg) ? 'rate'
    : res.status === 403 ? 'forbidden'
    : res.status === 409 && /empty/i.test(msg) ? 'empty'
    : res.status === 409 || res.status === 422 ? 'conflict'
    : res.status >= 500 ? 'server' : 'http';
  throw err;
}

/** Repo info, or a friendly error explaining what's wrong with the setup. */
export async function checkRepo(cfg) {
  try {
    const r = await gh(cfg, '');
    return { private: !!r.private, canWrite: r.permissions ? !!(r.permissions.push || r.permissions.admin) : true, fullName: r.full_name };
  } catch (e) {
    if (e.code === 'auth') e.message = 'GitHub didn’t accept that token. Check you copied all of it, and that it hasn’t expired.';
    if (e.code === 'not-found') e.message = `Can’t find “${cfg.repo}”. Check the name, and that the token was given access to this repo.`;
    throw e;
  }
}

/** The synced file: { sha, file } or null when nothing has been synced yet. */
export async function getFile(cfg, ref) {
  let meta;
  try {
    meta = await gh(cfg, `/contents/${SYNC_PATH}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`);
  } catch (e) {
    if (e.code === 'empty' || (e.code === 'not-found' && !ref)) return null;
    throw e;
  }
  let b64 = meta.content;
  if (!b64 || meta.encoding !== 'base64') b64 = (await gh(cfg, `/git/blobs/${meta.sha}`)).content; // files over 1 MB
  return { sha: meta.sha, file: JSON.parse(atob(b64.replace(/\s/g, ''))) };
}

/** Write the file. Fails with code 'conflict' if someone else wrote since `sha`. Returns the new sha. */
export async function putFile(cfg, file, sha, message) {
  const content = btoa(JSON.stringify(file)); // the file is pure ASCII (base64 inside)
  const r = await gh(cfg, `/contents/${SYNC_PATH}`, { method: 'PUT', body: JSON.stringify({ message, content, ...(sha ? { sha } : {}) }) });
  return r.content.sha;
}

/** Recent versions of the synced file, newest first. */
export async function listVersions(cfg) {
  const list = await gh(cfg, `/commits?path=${SYNC_PATH}&per_page=40`);
  return list.map((c) => ({ ref: c.sha, date: c.commit.committer?.date || c.commit.author?.date, message: c.commit.message }));
}
