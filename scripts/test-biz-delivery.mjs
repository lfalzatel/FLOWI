// Prueba de Mi negocio › entregas (lib/bizDelivery.ts).
// Uso: node scripts/test-biz-delivery.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const D = await loadTs('lib/bizDelivery.ts');
const { eq, done } = tester();
const today = new Date(2026, 11, 9, 10);

eq('día', D.dayKey(today), '2026-12-09');
const list = [
  { id: 'a', delivery: { status: 'pendiente', when: '2026-12-10' } },
  { id: 'b', delivery: { status: 'en_camino', when: '2026-12-08' } },
  { id: 'c', delivery: { status: 'entregado', when: '2026-12-01' } },
  { id: 'd' },
  { id: 'e', delivery: { status: 'cancelado', when: '2026-12-01' } },
];
const o = D.openDeliveries(list, today);
eq('por hacer, la más próxima primero', o.items.map(x => x.id), ['b', 'a']);
eq('atrasadas', o.late, 1);

eq('gasto al entregar', D.needsCostTx({ status: 'entregado', when: '', cost: 8000 }), true);
eq('sin costo no', D.needsCostTx({ status: 'entregado', when: '', cost: 0 }), false);
eq('ya anotado no', D.needsCostTx({ status: 'entregado', when: '', cost: 8000, costTxId: 'x' }), false);
eq('pendiente no', D.needsCostTx({ status: 'pendiente', when: '', cost: 8000 }), false);

eq('whatsapp celular colombiano', D.waLink('310 555 1234', 'Hola'), 'https://wa.me/573105551234?text=Hola');
eq('whatsapp con indicativo', D.waLink('+34 600 111 222', 'a b'), 'https://wa.me/34600111222?text=a%20b');
eq('sin número', D.waLink('', 'x'), null);
done();
