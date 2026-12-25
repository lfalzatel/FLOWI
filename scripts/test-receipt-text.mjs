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
fs.writeFileSync(out, js.replace("'./receiptTextItems'", "'./receiptTextItems.mjs'"));
fs.writeFileSync(path.join(outDir, 'receiptTextItems.mjs'), ts.transpileModule(fs.readFileSync(path.join(root, 'lib/receiptTextItems.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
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
check('sin la palabra TOTAL: la suma de los productos', sinTotal.total === 9700 && sinTotal.items.length === 3);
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

// Recibo de caja con códigos de producto y el TOTAL con las letras separadas (caso real)
const caja = total => parseReceiptText(`INVERSIONES JOMARA SAS
COMPROBANTE DE PAGO
Fecha: 2026/12/24
Hora : 12:05 a
Descripcion
Item U.M Pre-Uni Cant Total
GASEOSA POSTOBON 3125 DUO GRT LIQ
4944 UNI 15,100 1 15,100*
CILANTRO kg A GRANEL
900234 KG 17,000 0.190 3,230
LECHE MUA SEMIDESC
6113 SIX 4,400 1 26,400
${total}`);
const conTotal = caja('T O T A L ............ $141,354\nOtros : 007 TARJETA DEBITO 141,354');
check('TOTAL con letras separadas', conTotal.total === 141354 && conTotal.sure === true);
const conTarjeta = caja('T A T T . A L .... N\nOtros 007 TARJETA DEBITO 141,354');
check('sin leer TOTAL: lo pagado con tarjeta', conTarjeta.total === 141354 && conTarjeta.sure === true);
const cortado = caja('');
check('el código del producto no es el total', cortado.total === 15100 + 3230 + 26400 && !cortado.sure);
check('fecha año/mes/día con barras', conTotal.date === '2026-12-24');

// Productos: lo que de verdad leyó el celular de una factura arrugada y con sombra (varias cifras mal leídas)
const real = parseReceiptText(`COMPROBANTE DE PAGO
Caja 1005-01 Turno: 1 CASTRILL
Consec, $: - 7481 Fecha: 2026/12/24
Hora + 12:05 a
Cliente +: CONSUMIDOR FINAL VENTAS DE CO
Descripcion .
Ttem —U,M Pre-Uni; Cant Total
GASEOSA POSTOBON 3125m1 DUO GRT LIQ
4944 UNI 15.10 1 15,100
GASEOSA COCA COLA (2.51 ORIG
4882 UNI 9,350 1 9,350*
PANELA REAL DULCINELA 908g COQUITO
4284 UNI. 7,850 1 7,850
PAÑELA REAL DULCINELA 908g COQUITO
4284 UNI 7,850 1 7,850 |
MIX VEGETÁLES SAN MIGUEL 500g CONGELADOS
6790 UNI - 12,350 1 12,350
PASTEL POLLO TROCIFRES 4909
1985 UNI 25,950 1% 23,950
CROQUETAS YUCA MAFRY 980g CONGELADOR -
3522 UNI 17,350 1 17,350 "A
CILANTRO kg A GRANEL N f
900234 KG 17,000 0.190 3,20, Y
PINENTON ROJO Ko A GRANEL — 4 '
900100 KG 7,800 0.20 11,599 /
MARACUYA kg A GRANEL HL 4
900225 KG + 8,600 1.390 1.411,954
CEBOLLA HUEVO BLANCA SIN PELAR: Kg GRANEL
1. 900023 KG 6,290 0.705: 7 4,371 £Á
LECHE MUA 1.11 SEMIDESC/DESLAC UNT y
113 SIX - 4,400 1 26,400
- ——— > TP ÍA
TOTAL eddier.doo.s $141,384 ,— y
Otros + 007 TARJETA DEBITO — 141.394`);
check('salen los 12 productos', real.items?.length === 12);
check('valores de cada producto', real.items?.map(i => i.total).join() === '15100,9350,7850,7850,12350,23950,17350,3230,1599,11954,4371,26400');
check('la suma corrige la cifra mal leída del total', real.total === 141354);
check('kilos y paquete de 6', real.items?.[9].qty === 1.39 && real.items[9].unit === 'kg' && real.items[11].qty === 6 && real.items[11].price === 4400);
check('productos en un solo renglón', mercado.items?.map(i => `${i.name}=${i.total}`).join() === 'HUEVOS AA 30UND=16050,ARROZ DIANA 1KG=4450');
const porCant = parseReceiptText('TIENDA LA 10\nPAN 2 3.000 6.000\nLECHE ENTERA\n2 x 3.500 7.000\nTOTAL 13.000');
check('cantidad × precio, en uno o dos renglones', porCant.items?.map(i => `${i.qty}x${i.price}=${i.total}`).join() === '2x3000=6000,2x3500=7000');
check('si TOTAL y la tarjeta coinciden, la suma no los cambia', parseReceiptText('ARROZ 4.000\nPAPA 5.000\nTOTAL 9.500\nTARJETA DEBITO 9.500').total === 9500);
check('los comprobantes del banco no traen productos', !bbva.items && !nequi.items);

// Limpieza de la foto (lib/receiptClean.ts): papel con media hoja en sombra sobre una tela oscura
const cleanJs = path.join(outDir, 'receiptClean.mjs');
fs.writeFileSync(cleanJs, ts.transpileModule(fs.readFileSync(path.join(root, 'lib/receiptClean.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText);
const { cleanReceiptPixels } = await import(pathToFileURL(cleanJs).href);
const w = 300, h = 300, foto = new Uint8Array(w * h);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const papel = x > 80 && x < 220;
  const letra = papel && y % 20 < 3 && x > 100 && x < 200 && x % 8 < 3;
  const luz = y < 150 ? 210 : 110;
  foto[y * w + x] = !papel ? 15 + (x * 7 + y * 3) % 12 : letra ? luz * 0.4 : luz;
}
const limpia = cleanReceiptPixels(foto, w, h);
check('las letras quedan oscuras con luz y en sombra', limpia[40 * w + 105] < 60 && limpia[240 * w + 105] < 60);
check('el papel queda blanco con luz y en sombra', limpia[50 * w + 150] > 240 && limpia[250 * w + 150] > 240);
check('la tela del fondo desaparece', limpia[150 * w + 30] === 255 && limpia[150 * w + 280] === 255);
check('pantallazo oscuro: se deja la foto original', cleanReceiptPixels(new Uint8Array(w * h).fill(20), w, h) === null);

if (fails) { console.log(`\n${fails} prueba(s) fallaron`); process.exit(1); }
