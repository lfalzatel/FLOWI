// Prueba de gastos en otra moneda (lib/fx.ts): leer tasas escritas a mano y convertir.
// Uso: node scripts/test-fx.mjs   (sale con código 1 si alguna falla)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowi-fx-'));
const js = ts.transpileModule(fs.readFileSync(path.join(root, 'lib/fx.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const out = path.join(outDir, 'fx.mjs');
fs.writeFileSync(out, js);
const F = await import(pathToFileURL(out).href);

let fails = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.log(`✗ ${name}\n   esperado ${JSON.stringify(want)}\n   obtenido ${JSON.stringify(got)}`); }
  else console.log(`✓ ${name}`);
};

eq('tasa con miles y coma decimal', F.parseRate('4.123,45'), 4123.45);
eq('tasa con punto decimal', F.parseRate('4123.45'), 4123.45);
eq('tasa en inglés con miles', F.parseRate('4,123.45'), 4123.45);
eq('tasa entera con punto de miles', F.parseRate('4.123'), 4123);
eq('tasa pequeña con punto', F.parseRate('0.85'), 0.85);
eq('tasa pequeña con coma', F.parseRate('0,85'), 0.85);
eq('monto simple', F.parseRate('100'), 100);
eq('vacío', F.parseRate(''), null);
eq('cero no sirve', F.parseRate('0'), null);
eq('con símbolo', F.parseRate('$ 4.000'), 4000);

eq('100 dólares a pesos (sin centavos)', F.convertAmount(100, 4123.45, false), 412345);
eq('redondeo en pesos', F.convertAmount(12.99, 4123.45, false), 53564);
eq('dólares a euros (con centavos)', F.convertAmount(10, 0.8567, true), 8.57);

eq('tasa efectiva', F.effectiveRate(412345, 100), 4123.45);
eq('tasa efectiva sin monto', F.effectiveRate(1000, 0), 0);

eq('formato dólar en Colombia', F.formatForeign(100, 'USD', 'es-CO').replace(/\s/g, ' '), 'US$ 100,00');

console.log(fails ? `\n${fails} fallaron` : '\nTodo bien');
process.exit(fails ? 1 : 0);
