// Prueba del lector del reporte de información exógena de la DIAN (lib/taxExogena.ts).
// Uso: node scripts/test-exogena.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const X = await loadTs('lib/taxExogena.ts');
const { eq, done } = tester();

// ── Valores ──
eq('miles con punto', X.parseMoney('1.234.567'), 1234567);
eq('miles con coma y centavos', X.parseMoney('1,234,567.00'), 1234567);
eq('centavos con coma', X.parseMoney('$ 2.500.000,00'), 2500000);
eq('sin separadores', X.parseMoney('980000'), 980000);

// ── Clasificación ──
eq('rentas de trabajo → 220', X.classifyConcept('2276 Información de rentas de trabajo'), 'cert220');
eq('honorarios → retención', X.classifyConcept('Pagos o abonos en cuenta: honorarios'), 'retencion');
eq('cuenta de ahorros → banco', X.classifyConcept('Saldo cuenta de ahorros al 31 de diciembre'), 'bancos');
eq('CDT → inversiones', X.classifyConcept('Certificados de depósito a término CDT'), 'inversiones');
eq('tarjeta de crédito', X.classifyConcept('Consumos con tarjeta de crédito'), 'tarjeta');
eq('hipoteca → vivienda', X.classifyConcept('Intereses crédito hipotecario'), 'vivienda');
eq('pensión voluntaria', X.classifyConcept('Aportes a pensiones voluntarias'), 'voluntaria');
eq('AFC', X.classifyConcept('Depósitos en cuentas AFC'), 'voluntaria');
eq('préstamo → deuda', X.classifyConcept('Saldo de préstamos por pagar'), 'creditos');
eq('cesantías', X.classifyConcept('Saldo de cesantías'), 'cesantias');
eq('sin concepto, banco por nombre', X.classifyConcept('Saldo a diciembre', 'BANCOLOMBIA S.A.'), 'bancos');
eq('nada conocido', X.classifyConcept('Otros conceptos', 'ACME LTDA'), 'otro');

// ── Filas ──
{
  const r = X.readRow(['890.903.938-8', 'BANCOLOMBIA S.A.', 'Saldo cuenta de ahorros', '5.400.000']);
  eq('fila: NIT', r.nit, '890.903.938-8');
  eq('fila: entidad', r.entity, 'BANCOLOMBIA S.A.');
  eq('fila: concepto', r.concept, 'Saldo cuenta de ahorros');
  eq('fila: valor', r.value, 5400000);
}
{
  const r = X.readRow(['800224808', 'PORVENIR S.A.', 'Saldo de cesantías', '3200000']);
  eq('NIT sin puntos en la primera columna', r.nit, '800224808');
  eq('valor sin puntos', r.value, 3200000);
}

// ── Reporte completo ──
const table = [
  ['NIT', 'Razón social', 'Concepto', 'Valor'],
  ['860.034.313-7', 'DAVIVIENDA S.A.', 'Saldo cuenta de ahorros', '1.200.000'],
  ['860.034.313-7', 'DAVIVIENDA S.A.', 'Intereses cuenta de ahorros', '15.300'],
  ['860.034.313-7', 'DAVIVIENDA S.A.', 'Consumos con tarjeta de crédito', '8.700.000'],
  ['900.123.456-1', 'MI EMPRESA S.A.S.', '2276 Pagos laborales salario', '42.000.000'],
  ['899.999.284-4', 'FONDO NACIONAL DEL AHORRO', 'Ahorro voluntario contractual', '1.977.582'],
  ['FONDO DE PENSIONES PROTECCION S.A.'],
  ['', 'Aportes a pensiones voluntarias', '2.400.000'],
  ['Total', '', '', '56.292.882'],
];
const items = X.exogenaDocs(table);
const find = (doc, re) => items.find(i => i.doc === doc && re.test(i.entity));
eq('empleador pide el 220', find('cert220', /MI EMPRESA/)?.value, 42000000);
eq('Davivienda: saldo e intereses en un solo certificado', find('bancos', /DAVIVIENDA/)?.value, 1215300);
eq('Davivienda: tarjeta aparte', find('tarjeta', /DAVIVIENDA/)?.value, 8700000);
eq('FNA como banco', find('bancos', /FONDO NACIONAL/)?.value, 1977582);
eq('fila partida en dos usa la entidad de arriba', find('voluntaria', /PROTECCION/)?.value, 2400000);
eq('el 220 va primero', items[0].doc, 'cert220');
eq('ids distintos por entidad y documento', new Set(items.map(X.exoDocId)).size, items.filter(i => !/^total$/i.test(i.entity)).length);
eq('la fila de total no es una entidad', items.some(i => /^total$/i.test(i.entity)), false);

done();
