// Mi negocio › Inventario: cuántas unidades hay de cada producto.
// Entradas (llegó mercancía) suman, las ventas restan solas, y un ajuste deja el número que la persona contó.
// Vive dentro del producto (users/{uid}.businesses[].products[]): stock + los últimos movimientos, sin más
// lecturas de Firebase. Un producto sin `stock` no lleva inventario (como antes).
import type { BizProduct } from './bizProducts';

export type StockMoveKind = 'entrada' | 'venta' | 'ajuste';

export interface StockMove {
  at: string;        // fecha ISO
  kind: StockMoveKind;
  qty: number;       // + entra, − sale (en un ajuste: la diferencia con lo que había)
  cost?: number;     // costo por unidad de una entrada
  note?: string;     // cliente, proveedor…
}

export const MAX_MOVES = 30;

export const tracksStock = (p: Pick<BizProduct, 'stock'>) => typeof p.stock === 'number';

/** ¿Hay que avisar? Sin mínimo, avisa al llegar a 0. */
export function stockLevel(p: Pick<BizProduct, 'stock' | 'minStock'>): 'none' | 'ok' | 'low' | 'out' {
  if (!tracksStock(p)) return 'none';
  if ((p.stock as number) <= 0) return 'out';
  if (typeof p.minStock === 'number' && (p.stock as number) <= p.minStock) return 'low';
  return 'ok';
}

const withMove = (p: BizProduct, m: StockMove): BizProduct => ({ ...p, moves: [m, ...(p.moves || [])].slice(0, MAX_MOVES) });

/** Llegó mercancía: suma unidades (empieza a llevar inventario si no lo llevaba) y actualiza el costo si cambió. */
export function addEntry(p: BizProduct, qty: number, cost: number | null, at: Date, note?: string): BizProduct {
  const q = Math.max(0, Math.round(qty));
  if (!q) return p;
  const next: BizProduct = { ...p, stock: (p.stock || 0) + q, ...(cost != null && cost > 0 ? { cost } : {}) };
  return withMove(next, { at: at.toISOString(), kind: 'entrada', qty: q, ...(cost != null && cost > 0 ? { cost } : {}), ...(note ? { note } : {}) });
}

/** La persona contó y hay `counted` unidades: deja ese número y anota la diferencia. */
export function setCount(p: BizProduct, counted: number, at: Date): BizProduct {
  const c = Math.max(0, Math.round(counted));
  const diff = c - (p.stock || 0);
  if (tracksStock(p) && diff === 0) return p;
  return withMove({ ...p, stock: c }, { at: at.toISOString(), kind: 'ajuste', qty: diff });
}

/** Una venta: resta lo vendido de los productos que llevan inventario (puede quedar en negativo: se vendió sin anotar la entrada). */
export function applySale(products: BizProduct[], items: { productId: string; qty: number }[], at: Date, note?: string): BizProduct[] {
  const sold = new Map<string, number>();
  for (const i of items) sold.set(i.productId, (sold.get(i.productId) || 0) + i.qty);
  return products.map(p => {
    const q = sold.get(p.id);
    if (!q || !tracksStock(p)) return p;
    return withMove({ ...p, stock: (p.stock as number) - q }, { at: at.toISOString(), kind: 'venta', qty: -q, ...(note ? { note } : {}) });
  });
}

/** ¿Alguna venta se lleva más de lo que hay? Devuelve los productos que no alcanzan. */
export function shortages(products: BizProduct[], items: { productId: string; qty: number }[]): { name: string; have: number; want: number }[] {
  const out: { name: string; have: number; want: number }[] = [];
  for (const i of items) {
    const p = products.find(x => x.id === i.productId);
    if (p && tracksStock(p) && i.qty > (p.stock as number)) out.push({ name: p.name, have: Math.max(0, p.stock as number), want: i.qty });
  }
  return out;
}

/** Lo que vale la mercancía que hay (a costo). */
export const stockValue = (products: BizProduct[]) =>
  products.reduce((s, p) => s + (tracksStock(p) ? Math.max(0, p.stock as number) * (p.cost || 0) : 0), 0);

/** Se borró una venta: lo vendido vuelve al inventario (queda como ajuste, con nota). */
export function restoreSale(products: BizProduct[], items: { productId: string; qty: number }[], at: Date, note = 'Venta borrada'): BizProduct[] {
  const back = new Map<string, number>();
  for (const i of items) back.set(i.productId, (back.get(i.productId) || 0) + i.qty);
  return products.map(p => {
    const q = back.get(p.id);
    if (!q || !tracksStock(p)) return p;
    return withMove({ ...p, stock: (p.stock as number) + q }, { at: at.toISOString(), kind: 'ajuste', qty: q, note });
  });
}
