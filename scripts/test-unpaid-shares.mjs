// Prueba de countUnpaidShares (lib/shared.ts): lo que pagaste por otros cuenta como gasto hasta que te devuelven.
// Uso: node scripts/test-unpaid-shares.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const S = await loadTs('lib/shared.ts');
const { eq, done } = tester();
const date = new Date(2026, 11, 5);
const base = { type: 'gasto', amount: 0, date, category: 'Otros', shared: { total: 150500, paidByMe: true, people: [{ name: 'Ana', amount: 150500 }] } };
eq('sin abonos: cuenta todo lo que pagaste', S.countUnpaidShares([base])[0].amount, 150500);
eq('guarda tu parte aparte', S.countUnpaidShares([base])[0].ownAmount, 0);
const partial = { ...base, shared: { ...base.shared, people: [{ name: 'Ana', amount: 150500, payments: [{ amount: 100000, at: date.toISOString() }] }] } };
eq('con un abono baja', S.countUnpaidShares([partial])[0].amount, 50500);
const paid = { ...base, shared: { ...base.shared, people: [{ name: 'Ana', amount: 150500, settledAt: date.toISOString() }] } };
eq('pagado todo: queda tu parte', S.countUnpaidShares([paid])[0].amount, 0);
const half = { ...base, amount: 50000, shared: { total: 100000, paidByMe: true, people: [{ name: 'Ana', amount: 50000 }] } };
eq('mitad y mitad sin pagar: 100.000', S.countUnpaidShares([half])[0].amount, 100000);
const theyPaid = { ...base, amount: 30000, shared: { total: 60000, paidByMe: false, people: [{ name: 'Ana', amount: 30000 }] } };
eq('si pagó otro, no cambia', S.countUnpaidShares([theyPaid])[0].amount, 30000);
done();
