import { BUSINESS_CATEGORY_DEFS, EXPENSE_CATEGORY_DEFS, INCOME_CATEGORY_DEFS, normalizeText } from './categories';
import type { Account, Transaction } from './firestore';
import { accountFor } from './accounts';

// Modo negocio: separa la plata de un negocio (ventas de ropa, zapatos, catálogo…) de la personal.
// Un movimiento es del negocio si se marcó con "Es del negocio" (Transaction.business) o, si no
// se marcó, cuando su categoría es del grupo "Negocio" (Venta, Venta por catálogo, Inventario…).

const BUSINESS = {
  ingreso: new Set([...INCOME_CATEGORY_DEFS, ...BUSINESS_CATEGORY_DEFS].filter(c => c.type === 'ingreso' && c.group === 'Negocio').map(c => normalizeText(c.label))),
  gasto: new Set([...EXPENSE_CATEGORY_DEFS, ...BUSINESS_CATEGORY_DEFS].filter(c => c.type === 'gasto' && c.group === 'Negocio').map(c => normalizeText(c.label))),
};

// Compras de mercancía para vender (inventario), no gastos del negocio
const STOCK = new Set(['Inventario', ...BUSINESS_CATEGORY_DEFS
  .filter(c => c.type === 'gasto' && /para vender|^compra de|^surtido|^equipos y repuestos|^harina|^ingredientes|^materiales para manualidades/i.test(c.label))
  .map(c => c.label)].map(normalizeText));
export const isStockPurchase = (category: string) => STOCK.has(normalizeText(category || ''));

export function isBusinessCategory(category: string, type: 'gasto' | 'ingreso'): boolean {
  return BUSINESS[type].has(normalizeText(category || ''));
}

export function isBusinessTx(t: Transaction): boolean {
  return t.business ?? isBusinessCategory(t.category, t.type);
}

export interface BusinessMonth {
  sales: number;          // ventas (ingresos del negocio)
  costs: number;          // costos (mercancía, insumos, envíos…; con productos: el costo de lo vendido)
  profit: number;         // ganancia = ventas − costos
  cogs: number;           // costo de lo vendido con "Vender productos" (de Mis productos)
  stockBought: number;    // mercancía comprada para vender (no resta de la ganancia si se usa Mis productos)
  salesCount: number;
  byCategory: { label: string; type: 'gasto' | 'ingreso'; amount: number; count: number }[];
  items: Transaction[];   // movimientos del negocio del mes, del más reciente al más antiguo
}

const toDate = (v: any): Date => (v?.toDate ? v.toDate() : new Date(v));
const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function businessMonth(transactions: Transaction[], month: string): BusinessMonth {
  const items = transactions
    .filter(t => isBusinessTx(t) && monthOf(toDate(t.date)) === month)
    .sort((a, b) => toDate(b.date).getTime() - toDate(a.date).getTime());
  const cats = new Map<string, { label: string; type: 'gasto' | 'ingreso'; amount: number; count: number }>();
  let sales = 0, costs = 0, salesCount = 0, cogs = 0, stockBought = 0;
  // Si este mes se vendió con Mis productos, la ganancia usa el costo de lo vendido y la compra de
  // mercancía queda como inventario (si no, se restaría dos veces: al comprarla y al venderla).
  const withProducts = items.some(t => t.type === 'ingreso' && t.saleItems?.length);
  for (const t of items) {
    if (t.type === 'ingreso') {
      sales += t.amount; salesCount++;
      cogs += (t.saleItems || []).reduce((s, i) => s + i.qty * i.cost, 0);
    } else if (withProducts && isStockPurchase(t.category)) stockBought += t.amount;
    else costs += t.amount;
    const key = `${t.type}|${normalizeText(t.category)}`;
    const c = cats.get(key) || { label: t.category, type: t.type, amount: 0, count: 0 };
    c.amount += t.amount;
    c.count++;
    cats.set(key, c);
  }
  costs += cogs;
  return {
    sales, costs, profit: sales - costs, salesCount, cogs, stockBought,
    byCategory: Array.from(cats.values()).sort((a, b) => b.amount - a.amount),
    items,
  };
}

// ── Ganancia por venta ──────────────────────────────────────────────────────────────
// Una venta (ingreso del negocio) puede llevar sus costos: el producto, el envío, la comisión…
// Se guardan como gastos del negocio con el mismo saleId, así todo lo demás (saldos, totales) cuadra solo.

/** Costos que se le pueden poner a una venta, con la categoría del negocio a la que van. */
export const SALE_COST_KINDS = [
  { label: 'Producto', category: 'Inventario' },
  { label: 'Envío', category: 'Envíos a clientes' },
  { label: 'Comisión', category: 'Comisiones y plataformas' },
  { label: 'Empaque', category: 'Empaques' },
] as const;

export interface SaleSummary {
  sale: Transaction;
  costs: Transaction[];
  costTotal: number;
  profit: number;   // lo que te quedó de esa venta
}

/** Ventas del mes con sus costos y lo que dejó cada una (las que no tienen costos quedan con ganancia = venta). */
export function salesWithCosts(items: Transaction[], all: Transaction[]): SaleSummary[] {
  const bySale = new Map<string, Transaction[]>();
  for (const t of all) {
    if (t.type !== 'gasto' || !t.saleId) continue;
    bySale.set(t.saleId, [...(bySale.get(t.saleId) || []), t]);
  }
  return items
    .filter(t => t.type === 'ingreso')
    .map(sale => {
      const costs = sale.saleId ? bySale.get(sale.saleId) || [] : [];
      // Ventas con productos del catálogo: su costo viene de cada producto (lib/bizProducts.ts)
      const itemsCost = (sale.saleItems || []).reduce((s, i) => s + i.qty * i.cost, 0);
      const costTotal = costs.reduce((s, c) => s + c.amount, 0) + itemsCost;
      return { sale, costs, costTotal, profit: sale.amount - costTotal };
    });
}

// ── La plata del negocio dentro de cada cuenta ─────────────────────────────────────
// Lo que entró por ventas menos lo que salió en costos, por la cuenta donde se movió (desde que se
// registró el saldo de esa cuenta). El resto del saldo es plata personal (sueldo, etc.).

export function businessMoneyByAccount(accounts: Account[], transactions: Transaction[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of transactions) {
    if (!isBusinessTx(t)) continue;
    const id = accountFor(t, accounts);
    const acc = id ? accounts.find(a => a.id === id) : undefined;
    if (!acc) continue;
    const d = toDate(t.date);
    if (d.getTime() < new Date(acc.baseAt).getTime()) continue;
    out.set(id!, (out.get(id!) || 0) + (t.type === 'ingreso' ? t.amount : -t.amount));
  }
  return out;
}
