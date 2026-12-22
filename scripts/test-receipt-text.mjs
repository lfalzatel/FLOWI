// Prueba de la lectura de recibos sin IA (lib/receiptText.ts): total, fecha, hora y comercio del texto.
// Uso: node scripts/test-receipt-text.mjs   (sale con código 1 si alguna falla)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowi-rtext-'));
const js = ts.transpileModule(fs.readFileSync(path.join(root, 'lib/receiptText.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const out = path.join(outDir, 'receiptText.mjs');
fs.writeFileSync(out, js);
const { parseReceiptText, parseAmountText } = await import(pathToFileURL(out).href);

let fails = 0;
const check = (name, cond) => { if (!cond) fails++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

check('punto de miles', parseAmountText('$45.900') === 45900);
check('estilo inglés con centavos', parseAmountText('10,450.00') === 10450);
check('banco con centavos', parseAmountText('$ -382.939,00') === 382939);
check('millones', parseAmountText('1.250.000') === 1250000);

const mercado = parseReceiptText(`SUPERMERCADO LA ECONOMIA
NIT 900.123.456-7
Calle 10 # 20-30 Tel 3001234567
FACTURA POS No. 12345
Fecha: 15/12/2026 Hora: 06:42 p.m.
HUEVOS AA 30UND      16.050
ARROZ DIANA 1KG       4.450
SUBTOTAL             20.500
IVA                   1.200
TOTAL                21.700
EFECTIVO             50.000
CAMBIO               28.300`);
check('total del recibo (no subtotal ni efectivo)', mercado.total === 21700);
check('fecha día/mes/año', mercado.date === '2026-12-15');
check('hora', mercado.time === '06:42 p.m.');
check('comercio', mercado.merchant === 'SUPERMERCADO LA ECONOMIA');

const ingles = parseReceiptText(`D1 TIENDA
TOTAL A PAGAR
$225,040.00
TARJETA 225,040.00`);
check('total en el renglón siguiente y estilo inglés', ingles.total === 225040);

const sinTotal = parseReceiptText(`Panaderia El Trigal
pan 2.500
cafe 3.000
gaseosa 4.200`);
check('sin la palabra TOTAL: el valor mayor', sinTotal.total === 4200);
check('sin fecha', sinTotal.date === undefined);

const iso = parseReceiptText('Fecha 2026-11-30\nTotal $ 89.900');
check('fecha año-mes-día', iso.date === '2026-11-30' && iso.total === 89900);

const nada = parseReceiptText('foto borrosa sin numeros');
check('sin valores no inventa total', nada.total === undefined);

// Comprobante de la app del BBVA (cobro del 4x1.000)
const bbva = parseReceiptText(`BBVA
DETALLE DEL MOVIMIENTO
Concepto
Cargo por impuesto 4x1.000
Fecha de la operación
20 diciembre 2026
Hora
09:31 p.m.
VALOR
Valor de la operación
$-58,00`);
check('comprobante del banco: valor pequeño con $ y centavos', bbva.total === 58);
check('fecha con el mes en letras', bbva.date === '2026-12-20');
check('hora del comprobante', bbva.time === '09:31 p.m.');
check('concepto como descripción', bbva.description === 'Cargo por impuesto 4x1.000');
check('el año no se toma como valor', parseReceiptText('Fecha 3 de nov de 2026\nTotal $ 12.500').total === 12500);

// Comprobantes de Nequi: dice "¿Cuánto?" y la referencia y el celular parecen plata
const nequiText = (cuanto, cel, ref) => `Comprobante de pago
Envío Realizado
Para
Tienda 10
${cuanto}
$ 40.000,00
Número Nequi
${cel}
Fecha
22 de diciembre de 2026 a las 01:21 a. m.
Referencia
${ref}`;
const nequi = parseReceiptText(nequiText('¿Cuánto?', '300 379 0999', 'M00076619'));
check('Nequi: el valor de «¿Cuánto?»', nequi.total === 40000);
check('Nequi: para quién y fecha', nequi.merchant === 'Tienda 10' && nequi.date === '2026-12-22');
check('Nequi: celular con puntos y ¿ mal leído', parseReceiptText(nequiText('éCuanto?', '300.379.0999', '> M00076619')).total === 40000);
check('Nequi: aunque no se lea «¿Cuánto?», ni celular ni referencia', parseReceiptText(nequiText('xx', '300.379.0999', 'M00076619')).total === 40000);
check('referencia solo con números', parseReceiptText('pan 2.500\nReferencia\n876619').total === 2500);
check('«¿Cuánto?» y el valor en el mismo renglón', parseReceiptText('¿Cuánto? $ 15.000,00\nReferencia M9876543').total === 15000);
check('$ leído como S y COP pegado', parseReceiptText('Total S45.900').total === 45900 && parseReceiptText('Total COP45900').total === 45900);
check('dos columnas no parecen un celular', parseReceiptText('leche 325.000 4500').total === 325000);

if (fails) { console.log(`\n${fails} prueba(s) fallaron`); process.exit(1); }
