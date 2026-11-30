// Prueba de Mi negocio › Clientes que me deben (lib/bizCredit.ts).
// Uso: node scripts/test-biz-credit.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const C = await loadTs('lib/bizCredit.ts');
const { eq, done } = tester();
const fmt = n => `$${n.toLocaleString('es-CO')}`;

eq('lo que falta', C.debtLeft({ totalAmount: 240000, paidAmount: 100000 }), 140000);
eq('pagado de más no es negativo', C.debtLeft({ totalAmount: 1000, paidAmount: 1500 }), 0);
eq('celular colombiano', C.waPhone('300 123 4567'), '573001234567');
eq('con indicativo', C.waPhone('+34 612 345 678'), '34612345678');
eq('sin celular', C.waPhone(''), '');
const link = C.reminderLink({ title: 'Ana María', totalAmount: 240000, paidAmount: 100000, customerPhone: '3001234567', description: '2 × Tenis' }, 'Zapatería Lucía', fmt);
eq('recordatorio a su número', link.startsWith('https://wa.me/573001234567?text='), true);
const text = decodeURIComponent(link.split('text=')[1]);
eq('mensaje amable', [text.includes('Hola Ana'), text.includes('Zapatería Lucía'), text.includes(fmt(140000)), text.includes('2 × Tenis')], [true, true, true, true]);
done();
