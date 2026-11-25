import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface CartLine {
  articleId: number;
  qty: number;
  /** Обраний постачальник; не задано — найдешевший у наявності */
  supplierId?: number;
  /** Для показу до завантаження цін */
  label: string;
}

interface CartState {
  lines: CartLine[];
  count: number;
  add: (line: Omit<CartLine, 'qty'> & { qty?: number }) => void;
  setQty: (articleId: number, qty: number) => void;
  setSupplier: (articleId: number, supplierId: number | undefined) => void;
  remove: (articleId: number) => void;
  clear: () => void;
  has: (articleId: number) => boolean;
}

const CartContext = createContext<CartState | null>(null);
const KEY = 'partscope.cart.v1';

function read(): CartLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as CartLine[]).filter((l) => Number.isInteger(l.articleId) && l.qty > 0) : [];
  } catch {
    return [];
  }
}

/** Кошик деталей. Живе в браузері; ціни щоразу беруться свіжі з сервера. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(read);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(lines));
    } catch {
      /* приватний режим — кошик живе до перезавантаження */
    }
  }, [lines]);

  const add = useCallback((line: Omit<CartLine, 'qty'> & { qty?: number }) => {
    setLines((prev) => {
      const i = prev.findIndex((l) => l.articleId === line.articleId);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i]!, qty: next[i]!.qty + (line.qty ?? 1), supplierId: line.supplierId ?? next[i]!.supplierId };
        return next;
      }
      return [...prev, { ...line, qty: line.qty ?? 1 }];
    });
  }, []);

  const value = useMemo<CartState>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      add,
      setQty: (id, qty) => setLines((p) => p.map((l) => (l.articleId === id ? { ...l, qty: Math.max(1, Math.min(999, qty)) } : l))),
      setSupplier: (id, supplierId) => setLines((p) => p.map((l) => (l.articleId === id ? { ...l, supplierId } : l))),
      remove: (id) => setLines((p) => p.filter((l) => l.articleId !== id)),
      clear: () => setLines([]),
      has: (id) => lines.some((l) => l.articleId === id),
    }),
    [lines, add],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart поза CartProvider');
  return ctx;
}
