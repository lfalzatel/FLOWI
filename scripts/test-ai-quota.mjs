// Prueba del cupo gratis de Gemini (lib/aiAssist.ts), con Google simulado: si a un modelo se le acaba el
// cupo, responde el siguiente (también los "lite"), y no se vuelve a intentar con el agotado ese día.
// Uso: node scripts/test-ai-quota.mjs   (sale con código 1 si alguna falla)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const js = ts.transpileModule(fs.readFileSync(path.join(root, 'lib/aiAssist.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const stubs = {
  './categories': { BASE_CATEGORY_DEFS: [{ label: 'Mercado', type: 'gasto' }, { label: 'Otros', type: 'gasto' }], normalizeText: s => s.toLowerCase() },
  './firestore': { isFixedExpenseCategory: () => false },
};
const mod = { exports: {} };
new Function('exports', 'module', 'require', js)(mod.exports, mod, id => stubs[id] || {});
const { improveWithAi, connectGemini, readQuota } = mod.exports;

let fails = 0;
const check = (name, cond) => { if (!cond) fails++; console.log(`${cond ? '✓' : '✗'} ${name}`); };

const NAMES = ['gemini-flash-latest', 'gemini-9.1-flash', 'gemini-9.0-flash', 'gemini-8.0-flash', 'gemini-9.1-flash-lite', 'gemini-9.0-flash-lite', 'gemini-9.1-flash-image'];
const good = { candidates: [{ content: { parts: [{ text: '{"movimientos":[{"type":"gasto","amount":141354,"category":"Mercado","description":"mercado"}]}' }] } }] };
const perDay = '{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"},{"retryDelay":"20s"}]}}';
const perMinute = '{"error":{"details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"},{"retryDelay":"0.3s"}]}}';
let calls = [], answer = () => new Response(JSON.stringify(good));
globalThis.fetch = async url => {
  if (/\/models\?/.test(url)) return new Response(JSON.stringify({ models: NAMES.map(n => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }));
  const model = String(url).match(/models\/([^:]+):/)[1];
  calls.push(model);
  return answer(model);
};
const ask = async () => { calls = []; const t = Date.now(); const r = await improveWithAi('mercado', []); return { amount: r?.[0]?.amount, ms: Date.now() - t }; };
const connect = () => connectGemini('AIzaPruebaPruebaPrueba123');

check('distingue el cupo del día y el del minuto', readQuota(perDay).day && !readQuota(perMinute).day && readQuota(perMinute).waitMs === 300);
check('conecta', await connect());

let r = await ask();
check('si el primero responde, no prueba más ni espera', r.amount === 141354 && calls.length === 1 && r.ms < 200);

answer = m => (/lite/.test(m) ? new Response(JSON.stringify(good)) : new Response(perDay, { status: 429 }));
r = await ask();
check('sin cupo en los completos: responde un "lite"', r.amount === 141354 && /lite/.test(calls.at(-1)) && calls.length === 4);
r = await ask();
check('el mismo día ya no intenta con los agotados', r.amount === 141354 && calls.length === 1 && /lite/.test(calls[0]));

await connect();
let n = 0;
answer = () => (++n <= 5 ? new Response(perMinute, { status: 429 }) : new Response(JSON.stringify(good)));
r = await ask();
check('cupo del minuto lleno: espera lo que pide Google y vuelve a intentar', r.amount === 141354 && calls.length === 6 && r.ms >= 280);

await connect();
answer = () => new Response(perDay, { status: 429 });
r = await ask();
check('todo agotado: termina rápido, sin quedarse esperando', r.amount === undefined && calls.length === 5 && r.ms < 500);

if (fails) { console.log(`\n${fails} prueba(s) fallaron`); process.exit(1); }
