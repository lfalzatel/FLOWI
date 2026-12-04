// Metas de cada grupo del presupuesto (Mercado, Hogar, Obligaciones…) según lo que la persona gasta de
// verdad. El presupuesto global se reparte con la regla 50/30/20 (necesidades, deseos, ahorro) y, dentro
// de cada pilar, cada grupo recibe una parte según su promedio de los últimos 3 meses completos (80 %)
// y el peso de referencia del catálogo (20 %, para que un grupo sin historia no quede en cero).
// Sin historia, se usan solo los pesos de referencia (como antes). La persona puede fijar una meta a mano.
import { GROUP_BUDGET_CONFIG, type BudgetPillar } from '@/lib/categoryGroups';
import type { Transaction } from '@/lib/firestore';

export const PILLAR_SHARE: Record<BudgetPillar, number> = { necesidades: 0.5, deseos: 0.3, ahorro: 0.2 };
const HISTORY_WEIGHT = 0.8;

const toDate = (v: any): Date => (v?.toDate ? v.toDate() : new Date(v));
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Promedio mensual por grupo en los últimos `months` meses completos (sin contar el actual). */
export function groupHistory(
  transactions: Transaction[], groupOf: (category: string) => string, now = new Date(), months = 3,
): { avg: Record<string, number>; monthsWithData: number } {
  const keys = new Set<string>();
  for (let i = 1; i <= months; i++) keys.add(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  const sums: Record<string, number> = {};
  const seen = new Set<string>();
  for (const t of transactions) {
    if (t.type !== 'gasto' || !t.category) continue;
    const k = monthKey(toDate(t.date));
    if (!keys.has(k)) continue;
    seen.add(k);
    const g = groupOf(t.category);
    sums[g] = (sums[g] || 0) + (Number(t.amount) || 0);
  }
  const n = seen.size;
  const avg: Record<string, number> = {};
  if (n) for (const [g, s] of Object.entries(sums)) avg[g] = s / n;
  return { avg, monthsWithData: n };
}

/** Meta mensual de cada grupo. manual: metas que la persona fijó a mano (se respetan tal cual). */
export function groupTargets(
  globalBudget: number, history: Record<string, number>, manual: Record<string, number> = {},
): Record<string, { target: number; source: 'historia' | 'referencia' | 'manual' }> {
  const out: Record<string, { target: number; source: 'historia' | 'referencia' | 'manual' }> = {};
  if (globalBudget <= 0) return out;
  const groups = Object.keys(GROUP_BUDGET_CONFIG);
  for (const pillar of Object.keys(PILLAR_SHARE) as BudgetPillar[]) {
    const inPillar = groups.filter(g => GROUP_BUDGET_CONFIG[g].pillar === pillar && GROUP_BUDGET_CONFIG[g].weight > 0);
    // Lo fijado a mano sale primero del pilar; el resto se reparte entre los demás grupos
    const fixed = inPillar.filter(g => manual[g] > 0);
    fixed.forEach(g => { out[g] = { target: Math.round(manual[g]), source: 'manual' }; });
    const free = inPillar.filter(g => !(manual[g] > 0));
    const pool = Math.max(0, globalBudget * PILLAR_SHARE[pillar] - fixed.reduce((s, g) => s + manual[g], 0));
    const histTotal = free.reduce((s, g) => s + (history[g] || 0), 0);
    const weightTotal = free.reduce((s, g) => s + GROUP_BUDGET_CONFIG[g].weight, 0) || 1;
    for (const g of free) {
      const wShare = GROUP_BUDGET_CONFIG[g].weight / weightTotal;
      const share = histTotal > 0 ? HISTORY_WEIGHT * ((history[g] || 0) / histTotal) + (1 - HISTORY_WEIGHT) * wShare : wShare;
      out[g] = { target: Math.round(pool * share), source: histTotal > 0 ? 'historia' : 'referencia' };
    }
  }
  return out;
}
