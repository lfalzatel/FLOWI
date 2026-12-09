// Mi negocio › Mis productos: lo que vende la persona, con cuánto le cuesta y en cuánto lo vende.
// Se guardan en su perfil (users/{uid}.bizProducts): son pocos y así llegan con el perfil, sin más lecturas.
// Al vender, la venta (un ingreso del negocio) lleva saleItems: qué productos, cuántos, a qué precio y su
// costo en ese momento. Con eso se sabe cuánto deja cada producto y su porcentaje de ganancia.
import type { Transaction } from '@/lib/firestore';

export interface BizProduct {
  id: string;
  name: string;
  cost: number;   // lo que le cuesta (por unidad)
  price: number;  // en cuánto lo vende (por unidad)
  biz?: string;   // tipo de negocio (lib/categories.ts BUSINESS_TYPES), para la categoría de la venta
  wholesale?: number; // precio al por mayor (por unidad), opcional
  stock?: number;     // unidades que hay (inventario); si falta, no se lleva inventario de este producto
  minStock?: number;  // avisar cuando queden estas o menos
  moves?: import('./bizStock').StockMove[]; // últimas entradas, ventas y ajustes (lib/bizStock.ts)
}

export interface SaleItem {
  productId: string;
  name: string;
  qty: number;
  price: number; // precio de venta por unidad (puede tener descuento)
  cost: number;  // costo por unidad al momento de vender
}

export const newProductId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Lo que deja una unidad y su porcentaje sobre el precio de venta (margen). */
export function productMargin(p: { cost: number; price: number }): { profit: number; pct: number } {
  const profit = (p.price || 0) - (p.cost || 0);
  return { profit, pct: p.price > 0 ? Math.round((profit / p.price) * 100) : 0 };
}

/** Cuánto sobre el costo (lo que muchos llaman "le gano el X %"). */
export function markupPct(p: { cost: number; price: number }): number {
  return p.cost > 0 ? Math.round(((p.price - p.cost) / p.cost) * 100) : 0;
}

export const saleItemsTotal = (items: SaleItem[]) => items.reduce((s, i) => s + i.qty * i.price, 0);
export const saleItemsCost = (items: SaleItem[]) => items.reduce((s, i) => s + i.qty * i.cost, 0);

export interface ProductStat {
  productId: string;
  name: string;
  units: number;
  sales: number;
  cost: number;
  profit: number;
  pct: number; // ganancia / ventas
}

/** Por producto: unidades vendidas, ventas, costo y ganancia (de las ventas con productos). */
export function productStats(sales: Pick<Transaction, 'type' | 'saleItems'>[]): ProductStat[] {
  const map = new Map<string, ProductStat>();
  for (const t of sales) {
    if (t.type !== 'ingreso' || !t.saleItems?.length) continue;
    for (const it of t.saleItems) {
      const key = it.productId || it.name;
      const cur = map.get(key) || { productId: key, name: it.name, units: 0, sales: 0, cost: 0, profit: 0, pct: 0 };
      cur.units += it.qty;
      cur.sales += it.qty * it.price;
      cur.cost += it.qty * it.cost;
      map.set(key, cur);
    }
  }
  return Array.from(map.values())
    .map(s => ({ ...s, profit: s.sales - s.cost, pct: s.sales > 0 ? Math.round(((s.sales - s.cost) / s.sales) * 100) : 0 }))
    .sort((a, b) => b.profit - a.profit);
}

/** Descripción corta de una venta: "2 × Tenis Nike, 1 × Blusa". */
export const saleDescription = (items: SaleItem[]) =>
  items.map(i => `${i.qty} × ${i.name}`).join(', ').slice(0, 120);
