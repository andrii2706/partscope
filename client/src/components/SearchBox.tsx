import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { clearRecent, forgetSearch, readRecent } from '../lib/recentSearches';
import { Spinner } from './ui';

/**
 * Рядок пошуку: очищення (× або Esc), «/» з будь-якого місця сторінки ставить курсор у поле,
 * під полем — останні запити (стрілки, Enter, видалення по одному).
 */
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
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLFormElement>(null);
  const listId = useId();

  useEffect(() => setValue(initial), [initial]);

  // «/» — до пошуку з будь-якого місця (як на GitHub, YouTube)
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Клік поза полем закриває підказки
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const needle = value.trim().toLocaleLowerCase('uk');
  const suggestions = recent
    .filter((r) => r.toLocaleLowerCase('uk') !== needle && (!needle || r.toLocaleLowerCase('uk').includes(needle)))
    .slice(0, 6);
  const showList = open && suggestions.length > 0;

  const run = (q: string) => {
    const t = q.trim();
    if (!t) return;
    setValue(t);
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    onSearch(t);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(active >= 0 && showList ? suggestions[active]! : value);
  };

  const clear = () => {
    setValue('');
    setActive(-1);
    inputRef.current?.focus();
    setRecent(readRecent());
    setOpen(true);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && showList) {
      e.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && showList) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Escape') {
      if (showList) setOpen(false);
      else if (value) clear();
      else inputRef.current?.blur();
    }
  };

  return (
    <form ref={boxRef} onSubmit={submit} className="relative" role="search">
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
          ref={inputRef}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => {
            setRecent(readRecent());
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder="«граната», «пильник шруса», 8K0 407 151 або HU 6002 z…"
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-stone-400 ${large ? 'text-lg' : 'text-base'}`}
          autoFocus={large}
          maxLength={200}
          aria-label="Що шукаєте"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && showList ? `${listId}-${active}` : undefined}
          enterKeyHint="search"
          autoComplete="off"
        />
        {value && (
          <button
            type="button"
            onClick={clear}
            title="Очистити (Esc)"
            aria-label="Очистити поле пошуку"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-stone-100 hover:text-ink"
          >
            <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        )}
        {!value && !large && (
          <kbd
            className="hidden shrink-0 rounded-md bg-stone-100 px-1.5 py-0.5 font-sans text-xs text-muted ring-1 ring-line sm:inline"
            title="Натисніть «/», щоб почати пошук"
          >
            /
          </kbd>
        )}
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
          aria-label="Пошук за фото"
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

      {showList && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl bg-white text-left shadow-[0_12px_32px_rgba(0,0,0,0.12)] ring-1 ring-line">
          <div className="flex items-center justify-between px-4 pb-1 pt-2.5 text-xs text-muted">
            <span>Нещодавні запити</span>
            <button
              type="button"
              onClick={() => {
                clearRecent();
                setRecent([]);
                inputRef.current?.focus();
              }}
              className="rounded px-1 hover:text-ink"
            >
              Очистити історію
            </button>
          </div>
          <ul id={listId} role="listbox" className="pb-1.5">
            {suggestions.map((s, i) => (
              <li
                key={s}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                className={`group flex items-center gap-3 px-4 py-2 text-sm ${i === active ? 'bg-stone-100' : ''}`}
              >
                <svg className="size-4 shrink-0 text-stone-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .2.08.39.22.53l3 3a.75.75 0 1 0 1.06-1.06l-2.78-2.78V5Z"
                    clipRule="evenodd"
                  />
                </svg>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => run(s)} className="min-w-0 flex-1 truncate text-left">
                  {s}
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setRecent(forgetSearch(s))}
                  aria-label={`Прибрати «${s}» з історії`}
                  title="Прибрати з історії"
                  className="rounded p-0.5 text-stone-400 opacity-0 transition hover:text-ink group-hover:opacity-100 focus:opacity-100"
                >
                  <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                    <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
