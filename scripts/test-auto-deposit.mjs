// Prueba del aporte fijo mensual del ahorro programado (pendingAutoDeposits y editMovePatch en lib/investments.ts).
// Uso: node scripts/test-auto-deposit.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const I = await loadTs('lib/investments.ts');
const { eq, done } = tester();

const fna = (extra = {}) => ({
  id: 'f', userId: 'u', kind: 'ahorro', bank: 'FNA', amount: 150000, rateEA: 2, startDate: '2025-07-02', maturityDate: '',
  withholdingPct: 0, status: 'activo', fundings: [], autoDeposit: { amount: 150000, day: 2, accountId: 'BBVA', since: '2026-09-15' }, ...extra,
});
const now = new Date(2026, 11, 4, 10, 0); // 4 de diciembre de 2026

{
  const p = I.pendingAutoDeposits(fna(), now);
  eq('desde el 15 de sep, el día 2: oct, nov y dic', p.map(f => f.auto), ['2026-10', '2026-11', '2026-12']);
  eq('cada uno sale de la cuenta elegida como depósito', [p[0].amount, p[0].accountId, p[0].kind], [150000, 'BBVA', 'deposito']);
  eq('mismo resultado si se calcula otra vez (no duplica entre celulares)', I.pendingAutoDeposits(fna(), now), p);
}
{
  const ya = fna({ fundings: [{ at: new Date(2026, 9, 2, 12).toISOString(), amount: 150000, accountId: 'BBVA', kind: 'deposito', auto: '2026-10' }] });
  eq('lo ya registrado no se repite', I.pendingAutoDeposits(ya, now).map(f => f.auto), ['2026-11', '2026-12']);
  eq('el día aún no llega: ese mes espera', I.pendingAutoDeposits(fna({ autoDeposit: { amount: 1, day: 20, accountId: null, since: '2026-11-01' } }), now).map(f => f.auto), ['2026-11']);
  eq('día 31 en un mes corto cae el último día', I.pendingAutoDeposits(fna({ autoDeposit: { amount: 1, day: 31, accountId: null, since: '2026-11-01' } }), now).map(f => new Date(f.at).getDate()), [30]);
  eq('ahorro cerrado: nada', I.pendingAutoDeposits(fna({ status: 'cerrado' }), now).length, 0);
  eq('sin aporte fijo: nada', I.pendingAutoDeposits(fna({ autoDeposit: null }), now).length, 0);
}
{
  const p = I.pendingAutoDeposits(fna(), now);
  const inv = fna({ fundings: p });
  const patch = I.editMovePatch(inv, 'fundings', 1, null); // borra el de noviembre
  eq('borrar un aporte automático lo recuerda', patch.autoDeposit.skipped, ['2026-11']);
  eq('…y ese mes no se vuelve a registrar', I.pendingAutoDeposits({ ...inv, ...patch }, now).length, 0);
}

done();
