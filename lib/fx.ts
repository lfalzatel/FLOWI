// Gastos en otra moneda: tasa del día y conversión a la moneda de la persona.
// Tasas gratis y sin clave de ExchangeRate-API (open.er-api.com, se actualizan una vez al día; piden
// mencionarlos). Se guardan en el celular: sin internet se usa la última tasa conocida.
// Sin imports a propósito: scripts/test-fx.mjs transpila este archivo solo.

export interface FxRate {
  rate: number;   // 1 unidad de `from` = rate unidades de `to`
  at: number;     // cuándo la publicó el proveedor (ms)
  stale: boolean; // es una tasa guardada de antes (no se pudo consultar la de hoy)
}

/** Lo que se guarda en el movimiento cuando se pagó en otra moneda. */
export interface OriginalAmount {
  amount: number;   // valor en la otra moneda (100 dólares)
  currency: string; // código ISO (USD)
  rate: number;     // 1 USD = rate en la moneda de la persona (la efectiva: monto guardado ÷ amount)
}

// Monedas que se ofrecen primero al escoger (el resto sale de la lista completa de la app)
export const COMMON_FOREIGN = ['USD', 'EUR', 'MXN', 'BRL', 'GBP', 'CAD'];

const KEY = (from: string) => `flowi_fx_${from}`;
const FRESH_MS = 12 * 60 * 60 * 1000; // la tasa del proveedor cambia una vez al día

/** Lee un número escrito a mano: "4.123,45", "4123.45", "4,123.45" o "100". */
export function parseRate(text: string): number | null {
  const t = (text || '').replace(/[^\d.,]/g, '');
  if (!t) return null;
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  let norm: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // El que va de último es el decimal
    norm = lastComma > lastDot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (lastComma >= 0) {
    // Solo comas: "4,5" es decimal; "4,123" o "1,234,567" son miles
    const parts = t.split(',');
    norm = parts.length === 2 && parts[1].length !== 3 ? parts.join('.') : parts.join('');
  } else if (lastDot >= 0) {
    // Solo puntos: "4.5" o "0.85" es decimal; "4.123" o "1.234.567" son miles (así se escribe en Colombia)
    const parts = t.split('.');
    norm = parts.length === 2 && parts[1].length !== 3 ? t : parts.join('');
  } else norm = t;
  const n = Number(norm);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Valor en la moneda de la persona: sin centavos si su moneda no los usa (pesos), si no con 2 decimales. */
export function convertAmount(amount: number, rate: number, cents: boolean): number {
  const v = amount * rate;
  return cents ? Math.round(v * 100) / 100 : Math.round(v);
}

/** Tasa efectiva para guardar: lo que quedó en la moneda de la persona ÷ lo pagado en la otra moneda. */
export function effectiveRate(homeAmount: number, foreignAmount: number): number {
  if (!(foreignAmount > 0)) return 0;
  const r = homeAmount / foreignAmount;
  return Math.round(r * 1e6) / 1e6;
}

/** "US$ 100" / "100,00 €": con el símbolo que no se confunde con el peso ($). */
export function formatForeign(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'symbol', maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

function readCache(from: string): { at: number; saved: number; rates: Record<string, number> } | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY(from)) : null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

/** Tasa de hoy para pasar de `from` a `to` (null si no hay internet ni una guardada). */
export async function getRate(from: string, to: string): Promise<FxRate | null> {
  if (from === to) return { rate: 1, at: Date.now(), stale: false };
  const cached = readCache(from);
  const pick = (c: { at: number; rates: Record<string, number> }, stale: boolean): FxRate | null =>
    c.rates?.[to] ? { rate: c.rates[to], at: c.at, stale } : null;
  if (cached && Date.now() - cached.saved < FRESH_MS) {
    const r = pick(cached, false);
    if (r) return r;
  }
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), 8000);
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`, ctrl ? { signal: ctrl.signal } : undefined);
    clearTimeout(timer);
    const json = await res.json();
    if (json?.result === 'success' && json.rates) {
      const entry = { at: (json.time_last_update_unix || 0) * 1000 || Date.now(), saved: Date.now(), rates: json.rates as Record<string, number> };
      try { localStorage.setItem(KEY(from), JSON.stringify(entry)); } catch { /* sin espacio */ }
      return pick(entry, false);
    }
  } catch { /* sin internet o el proveedor no respondió */ }
  return cached ? pick(cached, true) : null;
}
