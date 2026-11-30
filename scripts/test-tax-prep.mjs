// Prueba de "Prepara tu declaración" (lib/taxPrep.ts): patrimonio y reporte para el contador.
// Uso: node scripts/test-tax-prep.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const P = await loadTs('lib/taxPrep.ts');
const S = await loadTs('lib/taxSummary.ts');
const { eq, done } = tester();
const uvt = 52374;
const pat = P.patrimony(50000000, 10000000, { casa: 200000000, vehiculo: 40000000, otrasDeudas: 5000000 }, uvt);
eq('bienes', pat.bienes, 240000000);
eq('bruto', pat.bruto, 290000000);
eq('deudas', pat.deudas, 15000000);
eq('líquido', pat.liquido, 275000000);
eq('tope 4.500 UVT', pat.tope, 235683000);
eq('pasa el tope', pat.overTope, true);
const y = S.taxYear([{ type: 'ingreso', category: 'Sueldo', amount: 1000, date: new Date('2026-02-01') }], 2026);
const csv = P.accountantCsv(y, pat, { retenciones: 77 }, 'Ana', s => s);
eq('reporte con retención', csv.includes('Retención en la fuente;77'), true);
eq('reporte con rentas de trabajo', csv.includes('Rentas de trabajo;1000'), true);
eq('documentos sin repetir', new Set(P.TAX_DOCS.map(d => d.id)).size, P.TAX_DOCS.length);
// Valores corregidos a mano (lápiz)
const y2 = S.taxYear([{ type: 'ingreso', category: 'Sueldo', amount: 1000, date: new Date('2026-02-01') }], 2026);
const o = P.applyOverrides(y2, { 'tax:trabajo': 5000, 'help:Medicina prepagada': 300 });
eq('cédula corregida', o.byKind.trabajo, 5000);
eq('ingresos brutos recalculados', o.incomeGross, 5000);
eq('gasto corregido', o.helpful.find(h => h.label === 'Medicina prepagada').amount, 300);
eq('sin correcciones queda igual', P.applyOverrides(y2, {}), y2);
done();
