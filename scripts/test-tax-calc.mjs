// Prueba del cálculo aproximado del impuesto de renta (lib/taxCalc.ts), con casos hechos a mano.
// Uso: node scripts/test-tax-calc.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const C = await loadTs('lib/taxCalc.ts');
const S = await loadTs('lib/taxSummary.ts');
const { eq, done } = tester();
const sueldo = (n) => [{ type: 'ingreso', category: 'Sueldo', amount: n, date: new Date('2026-06-01') }];
const near = (a, b) => Math.abs(a - b) <= 1000;

eq('tabla: hasta 1.090 UVT no paga', C.art241(1090), 0);
eq('tabla: 1.700 UVT = 115,9', Math.round(C.art241(1700) * 10) / 10, 115.9);
eq('tabla: 4.100 UVT = 788', Math.round(C.art241(4100)), 788);

// 1) Empleado con 120 millones al año, 4 % salud y 4 % pensión
let y = S.taxYear(sueldo(120000000), 2026);
let r = C.estimateTax(y, { salud: 4800000, pension: 4800000 }, {});
eq('empleado 120M: base gravable 82,8M', Math.round(r.baseGravable), 82800000);
eq('empleado 120M: impuesto ≈ 4.885.000', near(r.impuestoRenta, 4885000), true);

// 2) 60 millones al año: no paga
y = S.taxYear(sueldo(60000000), 2026);
r = C.estimateTax(y, { salud: 2400000, pension: 2400000 }, {});
eq('60M: impuesto 0', r.impuestoRenta, 0);

// 3) 400 millones, 2 dependientes, 20M de intereses de vivienda, 30M de retención
y = S.taxYear(sueldo(400000000), 2026);
r = C.estimateTax(y, { dependientes: 2, interesesVivienda: 20000000, retenciones: 30000000 }, {});
eq('400M: límite 1.340 UVT aplicado', r.steps.find(s => s.label === 'Límite del 40 % aplicado').value, 1340 * 52374);
eq('400M: impuesto ≈ 76.760.000', near(r.impuestoRenta, 76760000), true);
eq('400M: saldo a pagar ≈ 46.760.000', near(r.saldo, 46760000), true);

// 4) Premio de lotería al 20 %
y = S.taxYear([{ type: 'ingreso', category: 'Premio / lotería', amount: 10000000, date: new Date('2026-03-01') }], 2026);
r = C.estimateTax(y, {}, {});
eq('lotería 10M: 2.000.000', r.impuestoOcasional, 2000000);
done();
