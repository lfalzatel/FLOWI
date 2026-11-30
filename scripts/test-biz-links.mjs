// Prueba de fiados compartidos con clientes de FLOWI (lib/bizLinks.ts).
// Uso: node scripts/test-biz-links.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const L = await loadTs('lib/bizLinks.ts');
const { eq, done } = tester();
const debt = { title: 'Ana María', description: '2 × Tenis', totalAmount: 240000, paidAmount: 100000,
  payments: [{ id: 'p1', amount: 100000, date: new Date('2026-11-30T15:00:00Z') }] };

const first = L.mirrorPatch(debt, 'Zapatería Lucía', null);
eq('copia nueva con todo', [first.bizName, first.customerName, first.total, first.paid, first.payments[0].at], ['Zapatería Lucía', 'Ana María', 240000, 100000, '2026-11-30T15:00:00.000Z']);
eq('al día: nada que cambiar', L.mirrorPatch(debt, 'Zapatería Lucía', { ...first }), null);
const abono = { ...debt, paidAmount: 140000, payments: [...debt.payments, { id: 'p2', amount: 40000, date: new Date('2026-12-01T10:00:00Z') }] };
const patch = L.mirrorPatch(abono, 'Zapatería Lucía', { ...first });
eq('un abono: solo pagado y abonos', Object.keys(patch).sort(), ['paid', 'payments']);
eq('cambió el nombre del negocio', Object.keys(L.mirrorPatch(debt, 'Calzado Lucía', { ...first })), ['bizName']);
eq('lo que falta', L.linkLeft({ total: 240000, paid: 140000 }), 100000);
eq('clave del negocio (no de la persona)', L.bizKeyOf('uid123', 'b1'), 'uid123_b1');
done();
