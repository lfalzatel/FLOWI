// Prueba de "¿A dónde fue tu plata este mes?" (lib/moneyFlow.ts): siempre cuadra con el saldo de hoy.
// Uso: node scripts/test-money-flow.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const A = await loadTs('lib/accounts.ts');
const M = await loadTs('lib/moneyFlow.ts');
const { eq, done } = tester();

const now = new Date(2026, 11, 6, 12);
const d = (m, day) => new Date(2026, m, day, 10);
const accounts = [
  { id: 'bbva', name: 'BBVA', kind: 'banco', baseBalance: 1000000, baseAt: d(10, 1).toISOString(), isDefault: true, methods: ['BBVA'] },
  { id: 'nequi', name: 'Nequi', kind: 'billetera', baseBalance: 0, baseAt: d(10, 1).toISOString(), methods: ['Nequi'] },
  { id: 'card', name: 'Tarjeta', kind: 'credito', baseBalance: 0, baseAt: d(10, 1).toISOString(), methods: ['Tarjeta'] },
];
const tx = (type, amount, pm, date) => ({ type, amount, paymentMethod: pm, date, category: 'Otros' });
const transactions = [
  tx('ingreso', 3000000, 'BBVA', d(11, 1)),
  tx('gasto', 400000, 'BBVA', d(11, 2)),
  tx('gasto', 50000, 'Nequi', d(11, 3)),
  tx('gasto', 120000, 'Tarjeta', d(11, 3)),   // compra con tarjeta: no sale de las cuentas
  tx('gasto', 200000, 'BBVA', d(10, 20)),     // del mes pasado: va en el saldo inicial
];
const transfers = [
  { id: 't1', fromId: 'bbva', toId: 'card', amount: 120000, date: d(11, 4).toISOString() },
  { id: 't2', fromId: 'bbva', toId: 'nequi', amount: 100000, date: d(11, 4).toISOString() },
];
const investments = [
  { bank: 'X', fundings: [{ at: d(10, 29).toISOString(), amount: 500000, accountId: 'bbva', kind: 'apertura' }] },   // fin del mes pasado
  { bank: 'Y', fundings: [{ at: d(11, 5).toISOString(), amount: 300000, accountId: 'bbva', kind: 'apertura' }] },
];
const states = A.accountStates(accounts, transactions, transfers, investments, []);
const spend = states.filter(s => s.account.kind !== 'credito');
const kindOf = new Map(states.map(s => [s.account.id, s.account.kind === 'credito' ? 'credito' : 'gastar']));
const f = M.monthFlow(spend, kindOf, now);

eq('saldo inicial = lo de antes del mes', f.opening, 1000000 - 200000 - 500000);
eq('ingresos', f.income, 3000000);
eq('gastos desde cuentas (sin la compra con tarjeta)', f.spent, 450000);
eq('abonos a tarjeta', f.cardPays, 120000);
eq('invertido este mes', f.invested, 300000);
eq('traslado entre cuentas no aparece', f.other, 0);
eq('CDT de fin del mes pasado se avisa', f.investedBefore.map(x => x.amount), [500000]);
eq('cuadra con el saldo de hoy', f.opening + f.income + f.refunds - f.spent - f.cardPays - f.invested + f.investBack + f.adjust + f.other, f.closing);
eq('saldo de hoy', f.closing, spend.reduce((s, x) => s + x.balance, 0));
done();
