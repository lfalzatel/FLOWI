// Prueba de lastPaymentFor (lib/reminderDue.ts): el último pago de un recordatorio con comercio no se
// mezcla con otro comercio que comparte una palabra ("Google AI Pro" vs "Dlo*google youtube music").
// Uso: node scripts/test-last-payment.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const R = await loadTs('lib/reminderDue.ts');
const { eq, done } = tester();
const d = (m, day) => new Date(2026, m, day, 10);
const txs = [
  { type: 'gasto', category: 'Música', merchant: 'YT Music', description: 'Compra en Dlo*google youtube music', amount: 47900, date: d(11, 2), commitmentKey: 'r:yt' },
  { type: 'gasto', category: 'Apps e IA', merchant: 'Google AI Pro', description: 'Google AI pro', amount: 79000, date: d(10, 13) },
];
const ai = { id: 'ai', title: 'Google AI pro', merchant: 'Google AI Pro', category: 'Apps e IA' };
eq('Google AI Pro toma su propio pago, no el de YouTube Music', R.lastPaymentFor(ai, txs)?.amount, 79000);
const yt = { id: 'yt', title: 'YouTube music', merchant: 'YT Music', category: 'Música' };
eq('YT Music toma el suyo', R.lastPaymentFor(yt, txs)?.amount, 47900);
// Sin comercio en el pago, la descripción todavía sirve
eq('pago sin comercio reconocido por la descripción', R.lastPaymentFor(ai, [{ type: 'gasto', category: 'Apps e IA', description: 'Google AI pro diciembre', amount: 80000, date: d(11, 13) }])?.amount, 80000);
done();
