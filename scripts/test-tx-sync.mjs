// Prueba de "solo lo nuevo" (lib/txSync.ts): cuándo se vuelven a leer todos los movimientos.
// Uso: node scripts/test-tx-sync.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const S = await loadTs('lib/txSync.ts');
const { eq, done } = tester();
const DAY = 86400e3;
const now = Date.UTC(2026, 10, 29, 12);
const st = { last: now - DAY, full: now - 2 * DAY };

eq('primera vez en el celular: todo', S.needsFullSync(null, now, 0), true);
eq('sin nada guardado: todo', S.needsFullSync(st, now, 0), true);
eq('al día: solo lo nuevo', S.needsFullSync(st, now, 120), false);
eq('pasó una semana: todo', S.needsFullSync({ ...st, full: now - 8 * DAY }, now, 120), true);
eq('borró todo en otro celular: todo', S.needsFullSync(st, now, 120, now - DAY), true);
eq('borrado viejo ya leído: solo lo nuevo', S.needsFullSync(st, now, 120, now - 3 * DAY), false);
done();
