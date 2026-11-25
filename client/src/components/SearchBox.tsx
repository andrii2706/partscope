import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Spinner } from './ui';

export function SearchBox({
  initial,
  loading,
  photoEnabled,
  onSearch,
  onPhoto,
  large,
}: {
  initial: string;
  loading: boolean;
  photoEnabled: boolean;
  onSearch: (q: string) => void;
  onPhoto: (file: File) => void;
  large?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setValue(initial), [initial]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) onSearch(value.trim());
  };

  return (
    <form onSubmit={submit} className="relative">
      <div
        className={`flex items-center gap-2 rounded-xl bg-white ring-1 ring-line shadow-sm transition focus-within:ring-2 focus-within:ring-accent/40 ${
          large ? 'h-16 pl-5 pr-2' : 'h-12 pl-4 pr-1.5'
        }`}
      >
        <svg className="size-5 shrink-0 text-muted" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path
            fillRule="evenodd"
            d="M9 3.5a5.5 5.5 0 1 0 3.4 9.83l3.13 3.14a.75.75 0 1 0 1.06-1.06l-3.13-3.14A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z"
            clipRule="evenodd"
          />
        </svg>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="«граната», «пильник шруса», 8K0 407 151 або HU 6002 z…"
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-stone-400 ${large ? 'text-lg' : 'text-base'}`}
          autoFocus={large}
          maxLength={200}
          aria-label="Що шукаєте"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onPhoto(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={!photoEnabled}
          title={photoEnabled ? 'Пошук за фото деталі або етикетки' : 'Пошук за фото вмикається ключем Claude на сервері'}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-stone-100 hover:text-ink disabled:opacity-40"
        >
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.1-1.6A1 1 0 0 1 9.6 4h4.8a1 1 0 0 1 .8.4L16.3 6h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-8Z" />
            <circle cx="12" cy="12.5" r="3.5" />
          </svg>
        </button>
        <button
          disabled={loading || !value.trim()}
          className={`flex shrink-0 items-center justify-center rounded-xl bg-accent font-medium text-white transition hover:bg-accent/90 disabled:opacity-50 ${
            large ? 'h-12 px-6' : 'h-9 px-4 text-sm'
          }`}
        >
          {loading ? <Spinner className="size-5 text-white" /> : 'Знайти'}
        </button>
      </div>
    </form>
  );
}
