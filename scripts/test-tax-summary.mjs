// Prueba del resumen de declaración de renta (lib/taxSummary.ts).
// Uso: node scripts/test-tax-summary.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const T = await loadTs('lib/taxSummary.ts');
const { eq, done } = tester();
const tx = (type, category, amount, d) => ({ userId: 'u', type, category, amount, date: new Date(d) });
const list = [
  tx('ingreso', 'Sueldo', 60000000, '2026-03-01'),
  tx('ingreso', 'Prima', 5000000, '2026-06-30'),
  tx('ingreso', 'Arriendo recibido', 9000000, '2026-05-01'),
  tx('ingreso', 'Préstamo recibido', 20000000, '2026-02-01'),
  tx('ingreso', 'Mi categoría', 1000000, '2026-04-01'),
  tx('ingreso', 'Sueldo', 99000000, '2025-03-01'),
  tx('gasto', 'Medicina prepagada', 3000000, '2026-01-10'),
  tx('gasto', 'Mercado', 10000000, '2026-01-10'),
];
const y = T.taxYear(list, 2026);
eq('UVT 2026', y.uvt, 52374);
eq('tope ingresos 2026', y.topeIngresos, 73323600);
eq('trabajo (sueldo + prima)', y.byKind.trabajo, 65000000);
eq('capital (arriendo)', y.byKind.capital, 9000000);
eq('préstamo no es renta', y.byKind.no_renta, 20000000);
eq('propia = no laboral', y.byKind.no_laboral, 1000000);
eq('ingresos brutos sin préstamo', y.incomeGross, 75000000);
eq('le toca declarar', y.mustFile, true);
eq('consumos del año', y.spending, 13000000);
eq('medicina prepagada sirve', y.helpful.find(h => h.label === 'Medicina prepagada').amount, 3000000);
eq('año sin UVT usa el último', T.uvtOf(2030), 52374);
done();
