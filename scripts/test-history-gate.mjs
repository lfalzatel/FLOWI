// Prueba del bloqueo de años anteriores en el plan gratis (lib/historyGate.ts).
// Uso: node scripts/test-history-gate.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const G = await loadTs('lib/historyGate.ts');
const { eq, done } = tester();
const nov = new Date(2026, 10, 29, 12);
const jan = new Date(2027, 0, 10, 12);
const feb = new Date(2027, 1, 3, 12);

eq('corte en noviembre: 1 de diciembre pasado', G.freeCutoff(nov).toDateString(), new Date(2025, 11, 1).toDateString());
eq('corte en enero: 1 de diciembre', G.freeCutoff(jan).toDateString(), new Date(2026, 11, 1).toDateString());
eq('corte en febrero: 1 de diciembre pasado', G.freeCutoff(feb).toDateString(), new Date(2026, 11, 1).toDateString());

eq('gratis: este año se ve', G.isLockedPeriod(false, 'month', '2026-03', true, nov), false);
eq('gratis: diciembre pasado se ve en noviembre', G.isLockedPeriod(false, 'month', '2025-12', true, nov), false);
eq('gratis: noviembre pasado bloqueado', G.isLockedPeriod(false, 'month', '2025-11', true, nov), true);
eq('gratis: en enero se ve diciembre', G.isLockedPeriod(false, 'month', '2026-12', true, jan), false);
eq('gratis: en enero noviembre pasado bloqueado', G.isLockedPeriod(false, 'month', '2026-11', true, jan), true);
eq('gratis: en febrero diciembre se sigue viendo', G.isLockedPeriod(false, 'month', '2026-12', true, feb), false);
eq('gratis: un día del año pasado', G.isLockedPeriod(false, 'day', '2025-06-15', true, nov), true);
eq('gratis: semana que cruza el año se ve', G.isLockedPeriod(false, 'week', '2027-W01', true, feb), false);
eq('gratis: Todo con datos viejos', G.isLockedPeriod(false, 'all', '', true, nov), true);
eq('gratis: Todo sin datos viejos', G.isLockedPeriod(false, 'all', '', false, nov), false);
eq('Premium: nada bloqueado', G.isLockedPeriod(true, 'month', '2020-01', true, nov), false);
eq('año del aviso (mes)', G.lockedYear('month', '2025-08', nov), 2025);
eq('año del aviso (Todo, noviembre)', G.lockedYear('all', '', nov), 2025);
eq('año del aviso (Todo, enero)', G.lockedYear('all', '', jan), 2026);
done();
