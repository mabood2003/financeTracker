import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileUp, Sparkles } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { useApp } from '../lib/app.jsx';
import { parseCSV, readFileText } from '../lib/csv.js';
import AccountSelect, { defaultAccountId } from './AccountSelect.jsx';
import { DATE_FORMATS, detectDateFormat, formatDate, parseDateWithFormat } from '../lib/dates.js';
import { parseAmount } from '../lib/format.js';
import { findDuplicates, suggestCategory } from '../lib/finance.js';
import { Badge, Button, Field, Modal, Segmented, Select, Textarea, cx, useToast } from './ui.jsx';

const EXAMPLE = `Date,Description,Amount
2026-12-01,LOBLAWS #1234 TORONTO,-84.12
2026-12-02,TIM HORTONS #0456,-6.45
2026-12-03,PAYROLL DEPOSIT MAPLE TECH,2685.00
2026-12-04,NETFLIX.COM,-18.99`;

const HEADER_HINTS = {
  date: /date|posted|time/i,
  description: /desc|merchant|payee|name|memo|details|narrative|transaction$/i,
  amount: /^(amount|amt|cad\$?|value|total)$|amount/i,
  debit: /debit|withdraw|out|paid out|charges?/i,
  credit: /credit|deposit|paid in|payments?/i,
};

/** Strict check used for detection (parseAmount is lenient and would read "Store #33" as 33). */
const looksNumeric = (v) => /^[-−+(]?\s*[$€£]?\s*-?[\d,]*\.?\d+\s*\)?\s*(CR|DR|-)?$/i.test(String(v || '').trim());

function guessMapping(rows, hasHeader) {
  const header = hasHeader ? rows[0] : [];
  const body = rows.slice(hasHeader ? 1 : 0, (hasHeader ? 1 : 0) + 25);
  const ncol = Math.max(...rows.slice(0, 30).map((r) => r.length));
  const map = { date: '', description: '', description2: '', amount: '', debit: '', credit: '' };
  const used = new Set();
  const take = (key, idx) => { if (idx >= 0 && !used.has(idx)) { map[key] = String(idx); used.add(idx); } };

  if (hasHeader) {
    for (const key of ['date', 'debit', 'credit', 'amount', 'description']) {
      const idx = header.findIndex((h, i) => !used.has(i) && HEADER_HINTS[key].test(h));
      take(key, idx);
    }
  }
  // Content-based fallback.
  const col = (i) => body.map((r) => r[i] ?? '');
  if (!map.date) take('date', [...Array(ncol).keys()].find((i) => col(i).every((v) => DATE_FORMATS.some((f) => parseDateWithFormat(v, f.id)))) ?? -1);
  const numericCols = [...Array(ncol).keys()].filter((i) => !used.has(i) && col(i).filter((v) => v !== '').length && col(i).every((v) => v === '' || looksNumeric(v)));
  if (!map.amount && !map.debit) {
    // Two sparse numeric columns side by side = debit/credit (TD-style); otherwise first numeric = amount.
    const sparse = numericCols.filter((i) => col(i).some((v) => v === ''));
    if (sparse.length >= 2) { take('debit', sparse[0]); take('credit', sparse[1]); }
    else if (numericCols.length) take('amount', numericCols[0]);
  }
  if (!map.description) {
    let best = -1, bestLen = -1;
    for (let i = 0; i < ncol; i++) {
      if (used.has(i)) continue;
      const vals = col(i);
      if (vals.every((v) => looksNumeric(v) || v === '')) continue;
      const avg = vals.reduce((s, v) => s + v.length, 0) / (vals.length || 1);
      if (avg > bestLen) { bestLen = avg; best = i; }
    }
    take('description', best);
  }
  return map;
}

function detectHeader(rows) {
  if (rows.length < 2) return false;
  const first = rows[0];
  const anyDate = first.some((v) => DATE_FORMATS.some((f) => parseDateWithFormat(v, f.id)));
  const anyAmount = first.some((v) => looksNumeric(v));
  return !anyDate && !anyAmount;
}

export default function CsvImportModal({ open, onClose }) {
  const { data, actions } = useStore();
  const { fmt, catName } = useApp();
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState({});
  const [amountMode, setAmountMode] = useState('single');
  const [sign, setSign] = useState('negExpense');
  const [dateFormat, setDateFormat] = useState('ymd');
  const [account, setAccount] = useState(() => defaultAccountId(data.accounts, ['chequing']));
  // This modal stays mounted, so re-pick a valid account each time it opens (accounts may have changed).
  useEffect(() => {
    if (open && !data.accounts.some((a) => a.id === account && !a.archived)) setAccount(defaultAccountId(data.accounts, ['chequing']));
  }, [open, data.accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  const [overrides, setOverrides] = useState({}); // rowIndex -> { include, categoryId, type }

  const rows = useMemo(() => parseCSV(text), [text]);
  const headers = useMemo(() => {
    const n = Math.max(0, ...rows.slice(0, 30).map((r) => r.length));
    return Array.from({ length: n }, (_, i) => (hasHeader && rows[0]?.[i]) || `Column ${i + 1}`);
  }, [rows, hasHeader]);
  const body = useMemo(() => rows.slice(hasHeader ? 1 : 0), [rows, hasHeader]);

  const reset = () => {
    setStep(1); setText(''); setFileName(''); setOverrides({}); setMap({});
  };
  const close = () => { reset(); onClose(); };

  const goMap = () => {
    if (!rows.length) return;
    const header = detectHeader(rows);
    setHasHeader(header);
    const m = guessMapping(rows, header);
    setMap(m);
    setAmountMode(m.debit && !m.amount ? 'split' : 'single');
    const b = rows.slice(header ? 1 : 0);
    if (m.date) setDateFormat(detectDateFormat(b.slice(0, 50).map((r) => r[+m.date])));
    // Sign convention: credit-card exports often list purchases as positive.
    if (m.amount) {
      const vals = b.slice(0, 100).map((r) => parseAmount(r[+m.amount])).filter((v) => v != null);
      const pos = vals.filter((v) => v > 0).length;
      setSign(pos > vals.length * 0.8 && vals.length > 3 ? 'posExpense' : 'negExpense');
    }
    setOverrides({});
    setStep(2);
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setText(await readFileText(f));
    setFileName(f.name);
  };

  // Build preview rows from the current mapping.
  const parsed = useMemo(() => {
    if (step < 2) return [];
    const out = body.map((r, i) => {
      const date = map.date !== '' && map.date != null ? parseDateWithFormat(r[+map.date], dateFormat) : null;
      const desc = [map.description, map.description2].filter((x) => x !== '' && x != null).map((c) => r[+c] || '').filter(Boolean).join(' — ').trim();
      let signed = null;
      if (amountMode === 'single' && map.amount) {
        const v = parseAmount(r[+map.amount]);
        signed = v == null ? null : sign === 'negExpense' ? v : -v;
      } else if (amountMode === 'split') {
        const d = parseAmount(r[+map.debit]);
        const c = parseAmount(r[+map.credit]);
        if (d != null || c != null) signed = (c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0);
      }
      const type = signed == null ? 'expense' : signed >= 0 ? 'income' : 'expense';
      const amount = signed == null ? null : Math.abs(signed);
      return { i, date, description: desc || '(no description)', amount, type, valid: !!date && amount != null && amount !== 0 };
    });
    // Category suggestions use rules + history.
    for (const p of out) {
      const ov = overrides[p.i] || {};
      p.type = ov.type || p.type;
      const sug = suggestCategory(p.description, { rules: data.rules, transactions: data.transactions, type: p.type, categories: data.categories });
      p.suggested = sug;
      p.categoryId = ov.categoryId !== undefined ? ov.categoryId : sug?.categoryId || (p.type === 'income' ? 'cat-other-income' : 'cat-other');
      if (!data.categories.some((c) => c.id === p.categoryId && (p.type === 'transfer' || c.type === p.type))) p.categoryId = '';
    }
    const dups = findDuplicates(out.map((p) => ({ ...p, amount: p.amount ?? 0 })), data.transactions);
    // Duplicates within the file itself.
    const seen = new Map();
    out.forEach((p, idx) => {
      p.dup = p.valid ? dups[idx] : null;
      const k = `${p.date}|${p.amount}|${p.description}`;
      if (p.valid && seen.has(k) && !p.dup) p.dup = 'in-file';
      seen.set(k, true);
      const ov = overrides[p.i] || {};
      p.include = ov.include !== undefined ? ov.include : p.valid && !(p.dup === 'exact' || p.dup === 'likely');
    });
    return out;
  }, [step, body, map, dateFormat, amountMode, sign, overrides, data.rules, data.transactions, data.categories]);

  const setOv = (i, patch) => setOverrides((o) => ({ ...o, [i]: { ...o[i], ...patch } }));
  const selected = parsed.filter((p) => p.include && p.valid);
  const stats = {
    invalid: parsed.filter((p) => !p.valid).length,
    dup: parsed.filter((p) => p.dup && p.dup !== 'in-file').length,
    auto: parsed.filter((p) => p.suggested).length,
    income: selected.filter((p) => p.type === 'income').reduce((s, p) => s + p.amount, 0),
    expense: selected.filter((p) => p.type === 'expense').reduce((s, p) => s + p.amount, 0),
  };
  const mappingOk = map.date !== '' && map.date != null && map.description !== '' && (amountMode === 'single' ? !!map.amount : !!(map.debit || map.credit));

  const doImport = () => {
    const txs = selected.map((p) => ({
      date: p.date,
      type: p.type,
      amount: p.amount,
      categoryId: p.type === 'transfer' ? null : p.categoryId || null,
      description: p.description,
      account,
      toAccount: p.type === 'transfer' ? defaultAccountId(data.accounts, ['savings', 'chequing', 'credit'], account) : null,
      tags: ['imported'],
      notes: fileName ? `Imported from ${fileName}` : 'Imported from CSV',
    }));
    const added = actions.addTransactions(txs);
    toast(`Imported ${added.length} transactions`, {
      action: { label: 'Undo', onClick: () => actions.deleteTransactions(added.map((t) => t.id)) },
      duration: 8000,
    });
    close();
  };

  const colSelect = (key, label, optional) => (
    <Field label={label}>
      <Select value={map[key] ?? ''} onChange={(e) => setMap((m) => ({ ...m, [key]: e.target.value }))}>
        <option value="">{optional ? '— None —' : 'Select column…'}</option>
        {headers.map((h, i) => <option key={i} value={String(i)}>{h}{rows[hasHeader ? 1 : 0]?.[i] ? ` (e.g. ${String(rows[hasHeader ? 1 : 0][i]).slice(0, 24)})` : ''}</option>)}
      </Select>
    </Field>
  );

  return (
    <Modal
      open={open}
      onClose={close}
      size="xl"
      title="Import bank statement (CSV)"
      subtitle={step === 1 ? 'Step 1 of 3 — Paste or upload a CSV export from your bank' : step === 2 ? 'Step 2 of 3 — Map the columns' : 'Step 3 of 3 — Review and import'}
      footer={
        <>
          {step > 1 && <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(step - 1)} className="mr-auto">Back</Button>}
          <Button variant="ghost" onClick={close}>Cancel</Button>
          {step === 1 && <Button variant="primary" disabled={!rows.length} onClick={goMap}>Next: map columns</Button>}
          {step === 2 && <Button variant="primary" disabled={!mappingOk} onClick={() => setStep(3)}>Next: review {body.length} rows</Button>}
          {step === 3 && <Button variant="primary" disabled={!selected.length} onClick={doImport}>Import {selected.length} transactions</Button>}
        </>
      }
    >
      {step === 1 && (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-6 py-8 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-700 dark:hover:border-blue-600 dark:hover:bg-blue-950/20">
            <FileUp size={24} className="text-slate-400" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{fileName || 'Choose a .csv file'}</span>
            <span className="text-xs text-slate-500">Works with exports from RBC, TD, Scotiabank, BMO, CIBC, Tangerine, Amex and most others</span>
            <input type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={onFile} />
          </label>
          <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />or paste<span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" /></div>
          <Textarea rows={8} className="font-mono text-xs" placeholder={EXAMPLE} value={text} onChange={(e) => { setText(e.target.value); setFileName(''); }} />
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{rows.length ? `${rows.length} rows detected` : 'Expected columns: Date, Description, Amount (or Debit / Credit)'}</span>
            <button type="button" className="font-medium text-blue-600 hover:underline dark:text-blue-400" onClick={() => setText(EXAMPLE)}>Use example</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="First row">
              <Segmented value={hasHeader ? 'h' : 'd'} onChange={(v) => setHasHeader(v === 'h')} options={[{ value: 'h', label: 'Is a header' }, { value: 'd', label: 'Is data' }]} />
            </Field>
            {colSelect('date', 'Date column')}
            <Field label="Date format">
              <Select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}>
                {DATE_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </Select>
            </Field>
            <Field label="Import into account">
              <AccountSelect value={account} onChange={setAccount} />
            </Field>
            {colSelect('description', 'Description column')}
            {colSelect('description2', 'Extra description (optional)', true)}
            <Field label="Amounts are in">
              <Segmented value={amountMode} onChange={setAmountMode} options={[{ value: 'single', label: 'One column' }, { value: 'split', label: 'Debit + Credit' }]} />
            </Field>
            <div />
            {amountMode === 'single' ? (
              <>
                {colSelect('amount', 'Amount column')}
                <Field label="Sign convention" className="sm:col-span-2 lg:col-span-3">
                  <Segmented
                    value={sign}
                    onChange={setSign}
                    options={[{ value: 'negExpense', label: 'Negative = money out (bank accounts)' }, { value: 'posExpense', label: 'Positive = money out (credit cards)' }]}
                  />
                </Field>
              </>
            ) : (
              <>
                {colSelect('debit', 'Debit / withdrawal column')}
                {colSelect('credit', 'Credit / deposit column', true)}
              </>
            )}
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950">Raw file preview</div>
            <div className="max-h-56 overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white dark:bg-slate-900">
                  <tr>{headers.map((h, i) => <th key={i} className="px-3 py-1.5 text-left font-medium whitespace-nowrap text-slate-600 dark:text-slate-300">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {body.slice(0, 8).map((r, ri) => (
                    <tr key={ri} className="border-t border-slate-100 dark:border-slate-800">
                      {headers.map((_, i) => <td key={i} className="px-3 py-1.5 whitespace-nowrap text-slate-700 dark:text-slate-300">{r[i]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge tone="blue"><CheckCircle2 size={12} /> {selected.length} selected</Badge>
            <Badge tone="green">In: {fmt(stats.income)}</Badge>
            <Badge tone="slate">Out: {fmt(stats.expense)}</Badge>
            {stats.auto > 0 && <Badge tone="violet"><Sparkles size={12} /> {stats.auto} auto-categorized</Badge>}
            {stats.dup > 0 && <Badge tone="amber"><AlertTriangle size={12} /> {stats.dup} possible duplicates (unchecked)</Badge>}
            {stats.invalid > 0 && <Badge tone="red">{stats.invalid} rows couldn't be read — check date format / columns</Badge>}
          </div>
          <div className="max-h-[52vh] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-3 py-2 text-left">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-blue-600"
                      aria-label="Select all"
                      checked={parsed.filter((p) => p.valid).every((p) => p.include)}
                      onChange={(e) => setOverrides((o) => {
                        const n = { ...o };
                        parsed.forEach((p) => { if (p.valid) n[p.i] = { ...n[p.i], include: e.target.checked }; });
                        return n;
                      })}
                    />
                  </th>
                  <th className="px-3 py-2 text-left font-medium">Date</th>
                  <th className="px-3 py-2 text-left font-medium">Description</th>
                  <th className="px-3 py-2 text-left font-medium">Type</th>
                  <th className="px-3 py-2 text-left font-medium">Category</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {parsed.map((p) => (
                  <tr key={p.i} className={cx('border-t border-slate-100 dark:border-slate-800', !p.include && 'opacity-50', !p.valid && 'bg-red-50/50 dark:bg-red-950/20')}>
                    <td className="px-3 py-1.5">
                      <input type="checkbox" className="h-4 w-4 accent-blue-600" disabled={!p.valid} checked={p.include} onChange={(e) => setOv(p.i, { include: e.target.checked })} aria-label={`Include ${p.description}`} />
                    </td>
                    <td className="px-3 py-1.5 whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-300">{p.date ? formatDate(p.date) : <span className="text-red-600">Invalid date</span>}</td>
                    <td className="max-w-[280px] px-3 py-1.5">
                      <div className="truncate text-slate-800 dark:text-slate-200" title={p.description}>{p.description}</div>
                      {p.dup && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-400">
                          <AlertTriangle size={10} className="mr-0.5 inline" />
                          {p.dup === 'exact' ? 'Already imported' : p.dup === 'likely' ? 'Likely duplicate' : p.dup === 'in-file' ? 'Repeated in this file' : 'Possible duplicate (same amount within 3 days)'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <select
                        className="rounded-md border border-slate-200 bg-transparent px-1.5 py-1 text-xs dark:border-slate-700"
                        value={p.type}
                        onChange={(e) => setOv(p.i, { type: e.target.value, categoryId: undefined })}
                      >
                        <option value="expense">Expense</option>
                        <option value="income">Income</option>
                        <option value="transfer">Transfer</option>
                      </select>
                    </td>
                    <td className="px-3 py-1.5">
                      {p.type === 'transfer' ? (
                        <span className="text-xs text-slate-400">—</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <select
                            className="max-w-[150px] rounded-md border border-slate-200 bg-transparent px-1.5 py-1 text-xs dark:border-slate-700"
                            value={p.categoryId}
                            onChange={(e) => setOv(p.i, { categoryId: e.target.value })}
                          >
                            <option value="">Uncategorized</option>
                            {data.categories.filter((c) => c.type === p.type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          {p.suggested && p.categoryId === p.suggested.categoryId && <Sparkles size={12} className="shrink-0 text-violet-500" title={`From ${p.suggested.source}`} />}
                        </div>
                      )}
                    </td>
                    <td className={cx('px-3 py-1.5 text-right whitespace-nowrap tabular-nums', p.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-200')}>
                      {p.amount == null ? '—' : `${p.type === 'income' ? '+' : p.type === 'expense' ? '−' : ''}${fmt(p.amount)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Categories are auto-filled from your rules and past transactions with the same merchant (e.g. {catName('cat-groceries')} for Loblaws). Add rules on the Budgets & Categories tab to improve future imports.
          </p>
        </div>
      )}
    </Modal>
  );
}
