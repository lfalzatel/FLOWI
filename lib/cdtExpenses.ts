import { Investment, Transaction } from './firestore';
import { normalizeText } from './categories';
import { kindOf, parseDay } from './investments';

// Gastos que en realidad fueron la apertura de un CDT.
//
// Pasar plata a un CDT no es un gasto: la plata sigue siendo de la persona, solo cambia de lugar. Si se
// registró como gasto (categoría Inversiones o "CDT" en la descripción), infla lo gastado del mes y, al
// pagarse el CDT, el capital vuelve a parecer un ingreso. Aquí se emparejan esos gastos con el CDT que
// abrieron, para ofrecer pasarlos al CDT como su apertura (sale de la misma cuenta, pero no cuenta como gasto).

export interface CdtExpenseMatch {
  tx: Transaction;
  inv: Investment;
}

const DAY = 86400000;
const MAX_DAYS = 10; // el gasto y la apertura del CDT pueden diferir unos días

const toDate = (v: any): Date => (v instanceof Date ? v : v && typeof v.toDate === 'function' ? v.toDate() : new Date(v));

/** ¿Este gasto parece plata que se pasó a un CDT? */
export function looksLikeCdt(t: Transaction): boolean {
  if (t.type !== 'gasto' || (t as any).deleted || t.business) return false;
  return normalizeText(t.category || '') === 'inversiones' || /\bcdts?\b/.test(normalizeText(t.description || ''));
}

/** CDT activo cuya apertura no salió de ninguna cuenta registrada (por eso pudo quedar como gasto). */
const openedWithoutAccount = (inv: Investment) =>
  inv.status === 'activo' && kindOf(inv) === 'cdt' && !(inv.fundings || []).some(f => f.kind === 'apertura' && f.accountId);

/**
 * Empareja cada gasto que parece CDT con un CDT del mismo valor abierto en una fecha cercana.
 * Cada CDT se usa una sola vez (el gasto más cercano en fecha). `skip` son ids de gastos que la persona
 * dijo que no son un CDT.
 */
export function cdtExpenseMatches(transactions: Transaction[], investments: Investment[], skip: string[] = []): CdtExpenseMatch[] {
  const candidates = transactions.filter(t => t.id && !skip.includes(t.id) && looksLikeCdt(t));
  const pairs: { tx: Transaction; inv: Investment; days: number }[] = [];
  for (const inv of investments.filter(openedWithoutAccount)) {
    const start = parseDay(inv.startDate).getTime();
    for (const tx of candidates) {
      if (Math.abs(tx.amount - inv.amount) > 1) continue;
      const days = Math.abs(toDate(tx.date).getTime() - start) / DAY;
      if (days <= MAX_DAYS) pairs.push({ tx, inv, days });
    }
  }
  pairs.sort((a, b) => a.days - b.days);
  const usedTx = new Set<string>(), usedInv = new Set<string>();
  const out: CdtExpenseMatch[] = [];
  for (const p of pairs) {
    if (usedTx.has(p.tx.id!) || usedInv.has(p.inv.id!)) continue;
    usedTx.add(p.tx.id!); usedInv.add(p.inv.id!);
    out.push({ tx: p.tx, inv: p.inv });
  }
  return out;
}
