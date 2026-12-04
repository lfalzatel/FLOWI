// Prueba de las metas por grupo según los últimos 3 meses (lib/groupTargets.ts).
// Uso: node scripts/test-group-targets.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const T = await loadTs('lib/groupTargets.ts');
const { eq, done } = tester();
const now = new Date('2026-12-04T12:00:00');
const g = (amount, when, category) => ({ userId: 'u', type: 'gasto', amount, category, date: new Date(when) });
const groupOf = c => ({ Mercado: 'Mercado', Arriendo: 'Hogar y servicios', Cine: 'Ocio y viajes' }[c] || 'Otros');

// Promedio de los 3 meses completos (sin diciembre)
const tx = [g(600000, '2026-09-10T12:00', 'Mercado'), g(900000, '2026-10-10T12:00', 'Mercado'), g(900000, '2026-11-10T12:00', 'Mercado'),
  g(1500000, '2026-11-01T12:00', 'Arriendo'), g(99999999, '2026-12-01T12:00', 'Mercado'), g(5000000, '2026-06-01T12:00', 'Mercado')];
const h = T.groupHistory(tx, groupOf, now);
eq('meses con datos', h.monthsWithData, 3);
eq('mercado promedio', h.avg.Mercado, 800000);
eq('arriendo promedio', h.avg['Hogar y servicios'], 500000);

// Reparto: necesidades = 50 % de 4.000.000 = 2.000.000
const t = T.groupTargets(4000000, h.avg);
const nec = ['Hogar y servicios', 'Mercado', 'Transporte', 'Salud y cuidado', 'Obligaciones', 'Impuestos', 'Educación', 'Familia y mascotas'];
eq('necesidades suman el 50 %', Math.abs(nec.reduce((s, k) => s + t[k].target, 0) - 2000000) <= 10, true);
eq('mercado (más gastado) recibe más que transporte', t.Mercado.target > t.Transporte.target, true);
eq('grupo sin historia no queda en cero', t.Obligaciones.target > 0, true);
eq('origen: historia', t.Mercado.source, 'historia');
eq('negocio sin meta', t.Negocio, undefined);

// Meta fijada a mano se respeta y el resto del pilar se reparte entre los demás
const m = T.groupTargets(4000000, h.avg, { Mercado: 1000000 });
eq('manual se respeta', [m.Mercado.target, m.Mercado.source], [1000000, 'manual']);
eq('necesidades siguen sumando el 50 %', Math.abs(nec.reduce((s, k) => s + m[k].target, 0) - 2000000) <= 10, true);

// Sin historia: pesos de referencia (como antes)
const r = T.groupTargets(1000000, {});
eq('sin historia: hogar 20 %', r['Hogar y servicios'].target, 200000);
eq('sin presupuesto: sin metas', Object.keys(T.groupTargets(0, h.avg)).length, 0);
done();
