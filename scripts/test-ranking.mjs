// Prueba del orden del ranking del mes (lib/rankingCore.ts).
// Uso: node scripts/test-ranking.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const R = await loadTs('lib/rankingCore.ts');
const { eq, done } = tester();
const at = (ms) => ({ toMillis: () => ms });

const list = R.sortRank([
  { uid: 'a', count: 5, lastDayAt: at(300) },
  { uid: 'b', count: 9, lastDayAt: at(500) },
  { uid: 'c', count: 5, lastDayAt: at(100) },
  { uid: 'd', count: 0 },
]);
eq('más días primero', list[0].uid, 'b');
eq('empate: gana quien llegó primero', list.map(x => x.uid).join(''), 'bcad');
eq('puesto', R.placeOf(list, 'a'), 3);
eq('no está en la lista', R.placeOf(list, 'z'), null);
eq('días para alcanzar al de arriba', R.daysToNext(list, 'c'), 5);
eq('empatado con el de arriba: le falta 1', R.daysToNext(list, 'a'), 1);
eq('el primero no persigue a nadie', R.daysToNext(list, 'b'), 0);
eq('días que quedan: 2 de diciembre', R.daysLeftInMonth(new Date(2026, 11, 2)), 30);
eq('días que quedan: último día', R.daysLeftInMonth(new Date(2026, 10, 30)), 1);
done();
