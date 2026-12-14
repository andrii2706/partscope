import {
  forwardRef,
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

/** Кнопки й поля на телефоні — щонайменше 44 px заввишки */
export const TOUCH = 'max-sm:h-11';

type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'dark' | 'info' | 'danger';

/** Тихі мітки: світлий фон, без рамок і без великих літер */
const TONES: Record<Tone, string> = {
  neutral: 'bg-stone-100 text-stone-600',
  accent: 'bg-accent-soft text-accent',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  dark: 'bg-stone-200 text-ink',
  info: 'bg-accent-soft text-accent',
  danger: 'bg-red-50 text-red-700',
};

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-px text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  loading?: boolean;
};

/**
 * Кнопка. primary — одна головна дія на екрані; outline — звичайна; ghost — другорядна;
 * dark — нейтральна заливка (сіра, без чорного).
 */
export function Button({ variant = 'outline', size = 'md', className = '', icon, loading, children, disabled, ...rest }: ButtonProps) {
  const v = {
    primary: 'bg-accent text-white hover:bg-accent-hover',
    dark: 'bg-stone-100 text-ink hover:bg-stone-200',
    outline: 'bg-white text-ink ring-1 ring-line hover:bg-stone-50 hover:ring-stone-300',
    ghost: 'text-ink hover:bg-stone-100',
    danger: 'bg-white text-red-600 ring-1 ring-line hover:bg-red-50 hover:ring-red-200',
  }[variant];
  const s = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-sm', lg: 'h-12 px-6 text-base' }[size];
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 active:opacity-80 disabled:pointer-events-none disabled:opacity-45 ${v} ${s} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner className="size-4 text-current" /> : icon}
      {children}
    </button>
  );
}

/** Кругла кнопка-іконка з підказкою */
export function IconButton({
  label,
  children,
  tone = 'neutral',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'neutral' | 'accent' | 'danger' }) {
  const t = {
    neutral: 'text-muted hover:bg-stone-100 hover:text-ink',
    accent: 'text-accent hover:bg-accent-soft',
    danger: 'text-muted hover:bg-red-50 hover:text-red-600',
  }[tone];
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 active:opacity-70 disabled:opacity-40 ${t} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Chip({
  active,
  children,
  onClick,
  title,
  className = '',
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`rounded-full px-3 py-1.5 text-sm transition-colors duration-150 ${className} ${
        active ? 'bg-accent-soft text-accent ring-1 ring-accent/30' : 'bg-white text-ink ring-1 ring-line hover:bg-stone-50 hover:ring-stone-300'
      }`}
    >
      {children}
    </button>
  );
}

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return (
    <svg className={`animate-spin text-accent ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  side = false,
  wide = false,
  sheet = false,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  side?: boolean;
  wide?: boolean;
  /** Нижня шторка на всю ширину (телефон) */
  sheet?: boolean;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/30 animate-[fade_.15s_ease-out]" onClick={onClose} />
      <div
        className={
          sheet
            ? 'relative mt-auto flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-white shadow-xl animate-[sheet_.2s_ease-out]'
            : side
              ? 'relative ml-auto flex h-full w-full max-w-xl flex-col bg-white shadow-xl animate-[slide_.2s_ease-out]'
              : `relative m-auto flex max-h-[92vh] w-[calc(100%-2rem)] flex-col rounded-xl bg-white shadow-xl animate-[pop_.15s_ease-out] ${wide ? 'max-w-3xl' : 'max-w-lg'}`
        }
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 text-base font-semibold">{title}</div>
          <IconButton label="Закрити (Esc)" onClick={onClose}>
            <svg className="size-5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M5.3 4.3a1 1 0 0 0-1.4 1.4L8.6 10l-4.7 4.3a1 1 0 1 0 1.4 1.4L10 11.4l4.3 4.3a1 1 0 0 0 1.4-1.4L11.4 10l4.3-4.3a1 1 0 0 0-1.4-1.4L10 8.6 5.3 4.3Z" />
            </svg>
          </IconButton>
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-5">{children}</div>
        {footer && (
          <div className={`flex gap-2 border-t border-line px-5 py-3 ${sheet ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'justify-end'}`}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{children}</div>;
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  const t = {
    info: 'bg-accent-soft text-[#0b3f80]',
    warn: 'bg-warn-soft text-warn',
    ok: 'bg-ok-soft text-ok',
  }[tone];
  return <div className={`rounded-lg px-4 py-3 text-sm ${t}`}>{children}</div>;
}

// ---------- поля форм ----------

const fieldBase =
  'w-full rounded-lg bg-white px-3 text-sm ring-1 ring-stone-300 outline-none transition placeholder:text-stone-400 hover:ring-stone-400 focus:ring-2 focus:ring-accent disabled:bg-stone-100';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className = '', ...rest }, ref) {
  return <input ref={ref} className={`h-10 ${fieldBase} ${className}`} {...rest} />;
});

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`h-10 cursor-pointer ${fieldBase} ${className}`} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`min-h-20 py-2 ${fieldBase} ${className}`} {...rest} />;
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 hover:brightness-95 ${
        checked ? 'bg-accent' : 'bg-stone-300'
      }`}
    >
      <span
        className={`inline-block size-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-5.5' : 'translate-x-0.5'}`}
      />
    </button>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<[T, ReactNode]> }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg bg-stone-200/70 p-0.5 text-sm">
      {items.map(([k, l]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          className={`rounded-md px-3 py-1.5 font-medium transition-colors duration-150 ${
            value === k ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl bg-white px-6 py-10 text-center ring-1 ring-line">
      {icon && <div className="mb-3 text-stone-400">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Card({ children, className = '', interactive = false }: { children: ReactNode; className?: string; interactive?: boolean }) {
  return (
    <div
      className={`rounded-xl bg-white ring-1 ring-line ${interactive ? 'transition-colors duration-150 hover:ring-stone-300 hover:bg-stone-50/60' : ''} ${className}`}
    >
      {children}
    </div>
  );
}
