// Prueba del Hogar: reparto entre miembros (lib/households.ts) y cuentas del hogar (lib/householdSummary.ts).
// Uso: node scripts/test-households.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const H = await loadTs('lib/households.ts');
const S = await loadTs('lib/householdSummary.ts');
const { eq, done } = tester();

const two = { members: ['luis', 'ana'], split: null };
const three = { members: ['luis', 'ana', 'sofi'], split: null };

// ── Reparto ──
eq('pareja, partes iguales: a Ana le toca la mitad', H.householdShares(two, 'luis', 100000), [{ uid: 'ana', amount: 50000 }]);
eq('tres, partes iguales: pesos enteros hacia abajo', H.householdShares(three, 'luis', 100000), [{ uid: 'ana', amount: 33333 }, { uid: 'sofi', amount: 33333 }]);
eq('con centavos', H.householdShares(three, 'luis', 100, true), [{ uid: 'ana', amount: 33.33 }, { uid: 'sofi', amount: 33.33 }]);
const sixty = { members: ['luis', 'ana'], split: { luis: 60, ana: 40 } };
eq('60/40: pagó Luis, Ana pone 40 %', H.householdShares(sixty, 'luis', 200000), [{ uid: 'ana', amount: 80000 }]);
eq('60/40: pagó Ana, Luis pone 60 %', H.householdShares(sixty, 'ana', 200000), [{ uid: 'luis', amount: 120000 }]);
eq('reparto que no suma 100 vuelve a partes iguales', H.percentages({ members: ['a', 'b'], split: { a: 70, b: 20 } }), { a: 50, b: 50 });
eq('reparto sin un miembro nuevo vuelve a partes iguales', H.percentages({ members: ['a', 'b', 'c'], split: { a: 60, b: 40 } }).c, 100 / 3);
eq('texto del reparto', H.splitLabel({ ...sixty, names: { luis: 'Luis Alzate', ana: 'Ana Pérez' } }, 'Partes iguales'), 'Luis 60 % · Ana 40 %');

// ── Cuentas del hogar (vistas desde Luis) ──
const d = (s) => new Date(s);
const mine = {
  id: 't1', type: 'gasto', amount: 50000, category: 'Arriendo', date: d('2026-12-05T10:00:00'), householdId: 'h1',
  shared: { total: 100000, paidByMe: true, people: [{ name: 'Ana', amount: 50000, friendUid: 'ana' }] },
};
const fromAna = {
  id: 't2', type: 'gasto', amount: 30000, category: 'Mercado', date: d('2026-12-10T10:00:00'), householdId: 'h1', sharedLinkId: 'x_luis',
  shared: { total: 30000, paidByMe: false, people: [{ name: 'Ana', amount: 30000, friendUid: 'ana' }] },
};
const other = { id: 't3', type: 'gasto', amount: 9000, category: 'Comida', date: d('2026-12-11T10:00:00') };
const entries = S.householdEntries([mine, fromAna, other], 'h1', 'luis', { x_luis: 60000 });
eq('solo los gastos del hogar', entries.length, 2);
eq('el más reciente primero, con el total del enlace', [entries[0].payer, entries[0].total], ['ana', 60000]);
const paid = S.paidByMember(entries, d('2026-12-01'), d('2027-01-01'));
eq('cuánto puso cada uno en el mes', [paid.luis, paid.ana], [100000, 60000]);
const bal = S.memberBalances(entries, 'luis');
eq('Ana me debe 50.000 y le debo 30.000: neto 20.000', [bal[0].uid, bal[0].owesMe, bal[0].iOwe, bal[0].net], ['ana', 50000, 30000, 20000]);
const paidOff = { ...mine, shared: { ...mine.shared, people: [{ ...mine.shared.people[0], payments: [{ amount: 50000, at: '2026-12-06T00:00:00Z' }] }] } };
const bal2 = S.memberBalances(S.householdEntries([paidOff, fromAna], 'h1', 'luis', {}), 'luis');
eq('Ana ya pagó: solo queda lo que le debo', [bal2[0].owesMe, bal2[0].iOwe, bal2[0].net], [0, 30000, -30000]);

done();
