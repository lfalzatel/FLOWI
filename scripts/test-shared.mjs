// Prueba de los gastos compartidos (lib/shared.ts): partes, saldos por persona, movimientos de cuentas y enlace.
// Uso: node scripts/test-shared.mjs   (sale con código 1 si alguna falla)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowi-shared-'));
let js = ts.transpileModule(fs.readFileSync(path.join(root, 'lib/shared.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
// normalizeText de lib/categories (sin tildes, minúsculas) sin cargar todo el catálogo
js = js.replace(/import \{ normalizeText \} from '@\/lib\/categories';/,
  "const normalizeText = (t) => t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();");
const out = path.join(outDir, 'shared.mjs');
fs.writeFileSync(out, js);
const S = await import(pathToFileURL(out).href);

let fails = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.log(`✗ ${name}\n   esperado ${JSON.stringify(want)}\n   obtenido ${JSON.stringify(got)}`); }
  else console.log(`✓ ${name}`);
};

const d = new Date('2026-11-17T13:00:00');
eq('partes iguales 90.000 entre 3', S.equalShares(90000, 2), [30000, 30000]);
eq('partes iguales con residuo: los demás redondean hacia abajo', S.equalShares(100000, 2), [33333, 33333]);
eq('tu parte con residuo', S.myPart({ total: 100000, paidByMe: true, people: [{ name: 'Ana', amount: 33333 }, { name: 'Pedro', amount: 33333 }] }), 33334);

const almuerzo = { id: 'a', type: 'gasto', amount: 30000, category: 'Restaurantes', description: 'Almuerzo viernes', date: d,
  shared: { total: 90000, paidByMe: true, people: [{ name: 'Ana', amount: 30000 }, { name: 'Pedro', amount: 30000, settledAt: '2026-11-18T10:00:00.000Z' }] } };
const cine = { id: 'b', type: 'gasto', amount: 20000, category: 'Cine', description: 'Cine', date: new Date('2026-11-16T20:00:00'),
  shared: { total: 20000, paidByMe: false, people: [{ name: 'ána', amount: 20000 }] } };
const normal = { id: 'c', type: 'gasto', amount: 5000, category: 'Café', date: d };

eq('pendiente a mí', S.pendingToMe(almuerzo.shared), 30000);
eq('pendiente mío', S.pendingFromMe(cine.shared), 20000);

const b = S.sharedBalances([almuerzo, cine, normal]);
eq('personas (Ana y ána son la misma)', b.map(x => [x.name, x.owesMe, x.iOwe, x.net]), [['Ana', 30000, 20000, 10000], ['Pedro', 0, 0, 0]]);
eq('entradas de Ana', b[0].entries.map(e => [e.tx.id, e.amount, e.toMe, e.settled]), [['a', 30000, true, false], ['b', 20000, false, false]]);

eq('movimientos: pagué yo (sale total, entra lo de Pedro)', S.moneyMoves(almuerzo).map(m => m.amount), [-90000, 30000]);
eq('movimientos: pagó otro y no he pagado', S.moneyMoves(cine).map(m => m.amount), []);
eq('movimientos: pagó otro y ya le pagué',
  S.moneyMoves({ ...cine, shared: S.withSettled(cine.shared, [0], true, d) }).map(m => m.amount), [-20000]);
eq('movimientos: gasto normal', S.moneyMoves(normal).map(m => m.amount), [-5000]);

eq('nombres conocidos', S.knownPeople([almuerzo, cine]), ['Ana', 'Pedro']);

const link = S.shareLink({ p: 'Luis', i: [{ d: 'Almuerzo viernes ñandú', a: 30000, c: 'Restaurantes', f: '2026-11-17' }] });
eq('enlace ida y vuelta (con ñ)', S.readShareLink(new URL(link).searchParams.get('g')),
  { p: 'Luis', i: [{ d: 'Almuerzo viernes ñandú', a: 30000, c: 'Restaurantes', f: '2026-11-17' }] });
eq('enlace dañado', S.readShareLink('xx!!'), null);
eq('enlace con monto raro', S.readShareLink(Buffer.from(JSON.stringify({ i: [{ d: 'x', a: -5, c: '', f: '2026-11-17' }] })).toString('base64url')), null);

const msg = S.chargeMessage(b[0], n => `$${n}`, 'Luis Alzate');
eq('mensaje incluye lo pendiente y la invitación', [msg.includes('Hola Ana'), msg.includes('$30000'), msg.includes('/compartido?g='), msg.includes('gratis')], [true, true, true, true]);

// Abonos y "lo asumo yo"
const viaje = { total: 382939, paidByMe: true, people: [{ name: 'Leidy', amount: 382939 }] };
const ab1 = S.withPayment(viaje, 0, 100000, new Date('2026-11-20T10:00:00'), 'nequi');
eq('abono parcial: falta el resto', [S.pendingToMe(ab1), !!ab1.people[0].settledAt], [282939, false]);
const ab2 = S.withPayment(ab1, 0, 282939, new Date('2026-11-21T10:00:00'), 'nequi');
eq('abono que completa: saldado', [S.pendingToMe(ab2), !!ab2.people[0].settledAt], [0, true]);
eq('abonos entran a su cuenta', S.moneyMoves({ type: 'gasto', amount: 0, category: 'Viajes', date: d, shared: ab1 }).map(m => [m.amount, m.accountId ?? null]),
  [[-382939, null], [100000, 'nequi']]);
eq('borrar abono vuelve a pendiente', S.pendingToMe(S.withoutPayment(ab2, 0, 1)), 282939);
const asum = S.withAbsorbed(ab1, 0);
eq('lo asumo yo: sube tu gasto y queda a paz y salvo', [asum.added, S.pendingToMe(asum.shared), S.myPart(asum.shared)], [282939, 0, 282939]);
eq('saldo por persona descuenta abonos', S.sharedBalances([{ id: 'v', type: 'gasto', amount: 0, category: 'Viajes', date: d, shared: ab1 }])[0].owesMe, 282939);
const legacy = S.withPayment({ ...viaje, people: [{ name: 'Leidy', amount: 50000, settledAt: '2026-11-18T00:00:00Z' }] }, 0, 1, new Date());
eq('saldado antiguo conserva lo pagado al abonar', S.paidOf(legacy.people[0]), 50001);
const msg2 = S.chargeMessage(S.sharedBalances([{ id: 'v', type: 'gasto', amount: 0, category: 'Viajes', description: 'Despegar', date: d, shared: ab1 }])[0], n => `$${n}`);
eq('mensaje suave con lo que falta', [msg2.includes('Tienes un gasto compartido conmigo'), msg2.includes('$282939'), msg2.includes('ya abonaste $100000')], [true, true, true]);

// Amigo de FLOWI según el nombre escrito
const fr = [{ uid: 'lina', name: 'Lina' }, { uid: 'clau', name: 'Claudia García' }, { uid: 'ana1', name: 'Ana Pérez' }, { uid: 'ana2', name: 'Ana Gómez' }];
eq('nombre igual', S.matchFriend('claudia garcia', fr), 'clau');
eq('apellido de más', S.matchFriend('Lina Betancourt', fr), 'lina');
eq('solo el nombre', S.matchFriend('Claudia', fr), 'clau');
eq('dos posibles: ninguno', S.matchFriend('Ana', fr), null);
eq('otra persona', S.matchFriend('Pedro', fr), null);
eq('letras sueltas no', S.matchFriend('Li', fr), null);

console.log(fails ? `\n${fails} fallaron` : '\nTodas pasaron');
process.exit(fails ? 1 : 0);
