import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Info, Minus, X, XOctagon } from 'lucide-react';

export const cx = (...c) => c.filter(Boolean).join(' ');

// ---------- Layout ----------

export function Card({ className, children, ...rest }) {
  return (
    <section className={cx('rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-slate-900', className)} {...rest}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, actions, className }) {
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-medium text-slate-900 dark:text-slate-100">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[13px] text-slate-500 dark:text-slate-400">{eyebrow}</div>}
        <h1 className="font-display text-[38px] leading-[1.05] text-slate-900 dark:text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      {Icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
          <Icon size={20} />
        </div>
      )}
      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ---------- Controls ----------

const BTN = {
  primary: 'bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-100 dark:hover:bg-white/[0.06]',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  dangerGhost: 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40',
  accent: 'bg-slate-900 text-white hover:bg-slate-700',
};

export function Button({ variant = 'secondary', size = 'md', icon: Icon, className, children, ...rest }) {
  const sz = size === 'sm' ? 'h-8 px-3 text-[13px] gap-1.5' : size === 'xs' ? 'h-7 px-2.5 text-xs gap-1' : 'h-9 px-4 text-sm gap-2';
  return (
    <button
      type="button"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:pointer-events-none disabled:opacity-50',
        sz, BTN[variant], className
      )}
      {...rest}
    >
      {Icon && <Icon size={size === 'md' ? 16 : 14} strokeWidth={2} />}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, className, size = 16, tone = 'default', ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-40',
        tone === 'danger'
          ? 'text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400'
          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
        className
      )}
      {...rest}
    >
      <Icon size={size} />
    </button>
  );
}

const FIELD = 'rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-slate-900 focus:ring-3 focus:ring-slate-900/10 focus:outline-none disabled:opacity-60 dark:border-white/15 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-white/25 dark:focus:border-slate-300 dark:focus:ring-white/10';

export function Field({ label, hint, error, children, className }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{label}</span>}
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-500 dark:text-slate-500">{hint}</span> : null}
    </label>
  );
}

const hasWidth = (c) => /(^|\s)(w-|min-w-|flex-1)/.test(c || '');

export const Input = forwardRef(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(FIELD, 'h-9', hasWidth(className) ? '' : 'w-full', className)} {...rest} />;
});

export function Textarea({ className, ...rest }) {
  return <textarea className={cx(FIELD, 'w-full py-2', className)} {...rest} />;
}

export function Select({ className, children, ...rest }) {
  return (
    <select className={cx(FIELD, 'h-9 cursor-pointer pr-8', hasWidth(className) ? '' : 'w-full', className)} {...rest}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      {(label || description) && (
        <label htmlFor={id} className="min-w-0 cursor-pointer">
          {label && <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">{label}</span>}
          {description && <span className="block text-xs text-slate-500 dark:text-slate-400">{description}</span>}
        </label>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-50',
          checked ? 'bg-slate-900 dark:bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
        )}
      >
        <span className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-4.5' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}

export function Segmented({ value, onChange, options, size = 'md' }) {
  return (
    <div className="inline-flex rounded-full bg-slate-200/60 p-0.5 dark:bg-white/[0.06]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cx(
            'rounded-full font-medium transition-colors',
            size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-[13px]',
            value === o.value
              ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(0,0,0,0.08)] dark:bg-white/15 dark:text-white'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const CHIP = {
  blue: 'bg-blue-50 text-blue-600 ring-blue-600/10 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20',
  green: 'bg-emerald-50 text-emerald-600 ring-emerald-600/10 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  orange: 'bg-orange-50 text-orange-600 ring-orange-600/10 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-400/20',
  violet: 'bg-violet-50 text-violet-600 ring-violet-600/10 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-400/20',
  red: 'bg-red-50 text-red-600 ring-red-600/10 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-400/20',
  slate: 'bg-slate-100 text-slate-600 ring-slate-600/10 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
};

/** Small tinted square holding an icon (KPI tiles, list rows). */
export function IconChip({ icon: Icon, tone = 'blue', size = 32, className }) {
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-xl ring-1 ring-inset', CHIP[tone] || CHIP.blue, className)} style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  );
}

/** Standard KPI tile: label, big number, and a footer line. */
export function StatCard({ label, value, icon, tone = 'blue', valueClass, children, className }) {
  return (
    <Card className={cx('p-5', className)}>
      <div className="text-[13px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className={cx('mt-1.5 text-[26px] leading-tight font-medium tracking-tight tabular-nums', /text-(red|emerald|amber)/.test(valueClass || '') ? '' : 'text-slate-900 dark:text-white', valueClass)}>{value}</div>
      {children && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">{children}</div>}
    </Card>
  );
}

// ---------- Badges & status ----------

export function Badge({ children, tone = 'slate', className }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300',
    blue: 'bg-slate-100 text-slate-700 dark:bg-white/[0.07] dark:text-slate-200',
    green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    red: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
    violet: 'border border-slate-300 text-slate-700 dark:border-white/15 dark:text-slate-200',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', tones[tone], className)}>{children}</span>;
}

/**
 * Month-over-month delta. `goodWhen` says which direction is favourable,
 * so rising expenses read red and rising income reads green.
 */
export function DeltaBadge({ value, goodWhen = 'up', suffix = '%', title }) {
  if (value == null || !isFinite(value)) return <Badge tone="slate" className="tabular-nums">— n/a</Badge>;
  const flat = Math.abs(value) < 0.05;
  const up = value > 0;
  const good = flat ? null : (up && goodWhen === 'up') || (!up && goodWhen === 'down');
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span title={title}>
      <Badge tone={flat ? 'slate' : good ? 'green' : 'red'} className="tabular-nums">
        <Icon size={12} strokeWidth={2.5} />
        {flat ? '0.0' : Math.abs(value).toFixed(1)}
        {suffix}
      </Badge>
    </span>
  );
}

export const STATUS = {
  ok: { label: 'On track', bar: 'bg-[#0ca30c]', text: 'text-emerald-700 dark:text-emerald-400', icon: CheckCircle2 },
  warn: { label: 'Near limit', bar: 'bg-[#fab219]', text: 'text-amber-700 dark:text-amber-400', icon: AlertTriangle },
  over: { label: 'Over budget', bar: 'bg-[#d03b3b]', text: 'text-red-700 dark:text-red-400', icon: XOctagon },
  none: { label: 'No budget', bar: 'bg-slate-400', text: 'text-slate-500 dark:text-slate-400', icon: Info },
};

export function ProgressBar({ pct, status = 'ok', className, height = 'h-2' }) {
  const w = Math.max(0, Math.min(100, isFinite(pct) ? pct : 100));
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800', height, className)} role="progressbar" aria-valuenow={Math.round(isFinite(pct) ? pct : 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', STATUS[status]?.bar || status)} style={{ width: `${w}%` }} />
    </div>
  );
}

export function ColorDot({ color, size = 10, className }) {
  return <span className={cx('inline-block shrink-0 rounded-full', className)} style={{ width: size, height: size, background: color }} />;
}

// ---------- Modal ----------

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }) {
  const panelRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    // Focus the first input for fast keyboard entry.
    setTimeout(() => {
      const el = panelRef.current?.querySelector('input:not([type=checkbox]):not([type=hidden]), select, textarea, button');
      el?.focus();
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <div className="anim-fade absolute inset-0 bg-slate-950/40" onClick={onClose} />
      <div ref={panelRef} className={cx('anim-pop relative flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.25)] sm:rounded-2xl dark:border-white/10 dark:bg-slate-900', widths[size])}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-medium text-slate-900 dark:text-white">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Confirm', danger = true, requireText }) {
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(''); }, [open]);
  const blocked = requireText && typed.trim().toUpperCase() !== requireText.toUpperCase();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
        {children}
        {requireText && (
          <Field label={`Type ${requireText} to confirm`}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </Field>
        )}
      </div>
    </Modal>
  );
}

// ---------- Toasts ----------

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((message, { tone = 'default', action, duration = 5000 } = {}) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, message, tone, action }]);
    setTimeout(() => dismiss(id), duration);
  }, [dismiss]);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 left-4 z-[60] flex flex-col items-center gap-2 sm:left-auto sm:items-end" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="anim-pop pointer-events-auto flex max-w-sm items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl dark:bg-white dark:text-slate-900">
            {t.tone === 'error' ? <XOctagon size={16} className="shrink-0 text-red-400 dark:text-red-600" /> : <CheckCircle2 size={16} className="shrink-0 text-emerald-400 dark:text-emerald-600" />}
            <span className="min-w-0">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="ml-1 shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-blue-300 hover:bg-white/10 dark:text-blue-700 dark:hover:bg-slate-100"
                onClick={() => { t.action.onClick(); dismiss(t.id); }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="shrink-0 opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)}><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
