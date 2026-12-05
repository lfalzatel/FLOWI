// Prueba de gastos que en realidad fueron la apertura de un CDT (lib/cdtExpenses.ts).
// Uso: node scripts/test-cdt-expenses.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const C = await loadTs('lib/cdtExpenses.ts');
const { eq, done } = tester();

const cdt = (id, amount, startDate, extra = {}) => ({ id, userId: 'u', kind: 'cdt', bank: 'Bancolombia', amount, rateEA: 10, startDate, maturityDate: '2027-02-01', withholdingPct: 4, status: 'activo', ...extra });
const gasto = (id, amount, date, extra = {}) => ({ id, userId: 'u', type: 'gasto', amount, category: 'Inversiones', description: '', date: new Date(date), ...extra });

{
  const invs = [cdt('a', 1200000, '2026-10-30'), cdt('b', 500000, '2026-10-30', { bank: 'BBVA' })];
  const txs = [
    gasto('g1', 1200000, '2026-11-01T15:00:00', { description: 'CDT millón 200 bancolombia' }),
    gasto('g2', 500000, '2026-11-02T15:00:00', { description: 'CDT hasta enero 31' }),
    gasto('g3', 270000, '2026-07-07T15:00:00', { description: 'Mabel colegio' }), // Inversiones, pero sin CDT de ese valor
  ];
  const m = C.cdtExpenseMatches(txs, invs);
  eq('empareja cada gasto con su CDT', m.map(x => `${x.tx.id}→${x.inv.id}`).sort(), ['g1→a', 'g2→b']);
  eq('lo que la persona dijo que no es CDT se salta', C.cdtExpenseMatches(txs, invs, ['g1']).map(x => x.tx.id), ['g2']);
}
{
  const conCuenta = cdt('c', 1000000, '2026-11-30', { fundings: [{ at: '2026-11-30T20:49:00Z', amount: 1000000, accountId: 'BBVA', kind: 'apertura' }] });
  eq('un CDT que ya salió de una cuenta no se empareja', C.cdtExpenseMatches([gasto('g4', 1000000, '2026-11-30T12:00:00')], [conCuenta]).length, 0);
  eq('fecha muy lejana no se empareja', C.cdtExpenseMatches([gasto('g5', 1000000, '2026-08-01T12:00:00')], [cdt('d', 1000000, '2026-11-30')]).length, 0);
  eq('un CDT cerrado no se empareja', C.cdtExpenseMatches([gasto('g6', 1000000, '2026-11-29T12:00:00')], [cdt('e', 1000000, '2026-11-30', { status: 'cerrado' })]).length, 0);
  eq('"cdt" en la descripción cuenta aunque la categoría sea otra', C.looksLikeCdt(gasto('g7', 1, '2026-11-01', { category: 'Otros', description: 'Abrí un CDT' })), true);
  eq('un ingreso nunca es apertura', C.looksLikeCdt({ ...gasto('g8', 1, '2026-11-01'), type: 'ingreso' }), false);
}

done();
