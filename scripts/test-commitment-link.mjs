// Prueba de unir un gasto con su compromiso (lib/commitments.ts y la campana en lib/reminderDue.ts).
// Uso: node scripts/test-commitment-link.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const C = await loadTs('lib/commitments.ts');
const R = await loadTs('lib/reminderDue.ts');
const { eq, done } = tester();
const now = new Date('2026-12-10T12:00:00');
let n = 0;
const g = (amount, when, category, description, extra = {}) => ({ id: `t${n++}`, userId: 'u', type: 'gasto', amount, category, description, date: new Date(when), ...extra });
const rem = { id: 'santi', userId: 'u', title: 'Pago Santiago', type: 'monthly', dayOfMonth: 5, active: true, kind: 'payment', amount: 500000 };

// Un recibo guardado como gasto normal (categoría Otros) no cubre el recordatorio
const recibo = g(577500, '2026-12-01T14:32:00', 'Otros', 'Pago mes de Santiago y pago quincena');
let s = C.getCommitments([recibo], [rem], [], now);
eq('sin unir sigue pendiente', s.pending.map(c => c.key), ['r:santi']);

// Sugerencias: el recibo se parece al compromiso por el nombre
const otro = g(30000, '2026-12-03', 'Mercado', 'Tienda');
eq('gastos sugeridos, el parecido primero', C.expensesForCommitment(s.pending[0], [otro, recibo]).map(t => t.description), ['Pago mes de Santiago y pago quincena', 'Tienda']);
eq('compromiso sugerido para el recibo', C.rankCommitmentsFor(s.pending, recibo)[0].key, 'r:santi');

// Unido: queda pagado con el valor del gasto y como gasto fijo
const unido = { ...recibo, ...C.linkFields(s.pending[0]) };
eq('campos del enlace', C.linkFields(s.pending[0]), { isFixed: true, commitmentKey: 'r:santi' });
s = C.getCommitments([unido], [rem], [], now);
eq('unido ya no está pendiente', s.pending.length, 0);
eq('aparece en ya pagados', s.paid.map(p => [p.key, p.amount, p.how]), [['r:santi', 577500, 'registrado']]);
eq('ya unido no se vuelve a sugerir', C.expensesForCommitment({ ...rem, key: 'x', title: 'x', category: '', dueDate: now, amount: 1, exactDate: true, daysLeft: 0 }, [unido]).length, 0);

// Un gasto unido a un compromiso no cubre otro de la misma categoría
const agua = { id: 'agua', userId: 'u', title: 'Agua', type: 'monthly', dayOfMonth: 8, active: true, kind: 'payment', category: 'Agua' };
const luz = { id: 'luz', userId: 'u', title: 'Luz', type: 'monthly', dayOfMonth: 8, active: true, kind: 'payment', category: 'Agua' };
s = C.getCommitments([g(80000, '2026-12-07', 'Agua', 'Factura', { isFixed: true, commitmentKey: 'r:luz' })], [agua, luz], [], now);
eq('solo cubre el suyo', s.pending.map(c => c.key), ['r:agua']);

// Gasto fijo habitual sin recordatorio (sale del mes pasado), unido con su clave
const nov = g(1200000, '2026-11-02T12:00:00', 'Arriendo', 'Arriendo apto', { isFixed: true });
s = C.getCommitments([nov], [], [], now);
eq('arriendo pendiente', s.pending.map(c => c.key), ['c:arriendo']);
s = C.getCommitments([nov, g(1200000, '2026-12-02', 'Otros', 'Transferencia', { isFixed: true, commitmentKey: 'c:arriendo' })], [], [], now);
eq('arriendo pagado al unir', s.pending.length, 0);

// La campana: el gasto unido cuenta como pagado aunque sea de otra categoría
const due = R.getPendingDue({ ...rem, category: 'Hijos', paidDates: ['2026-11-05'] }, new Date('2026-12-04T09:00:00'), [unido]);
eq('campana: unido no avisa', due, null);
const due2 = R.getPendingDue({ ...rem, category: 'Hijos', paidDates: ['2026-11-05'] }, new Date('2026-12-04T09:00:00'), [recibo]);
eq('campana: sin unir sí avisa', !!due2, true);

// Proponer recordatorio: el arriendo se pagó en noviembre y en diciembre, y no tiene recordatorio
const dic = g(1200000, '2026-12-03', 'Arriendo', 'Arriendo apto', { isFixed: true });
s = C.getCommitments([nov, dic], [], [], now);
eq('propone recordar el arriendo', C.reminderSuggestion(s)?.key, 'c:arriendo');
eq('no vuelve a preguntar si ya respondió', C.reminderSuggestion(s, ['c:arriendo']), null);
eq('sin repetirse este mes no propone', C.reminderSuggestion(C.getCommitments([nov], [], [], now)), null);
const nuevo = C.reminderFromCommitment(s.paid[0]);
eq('recordatorio armado', [nuevo.type, nuevo.dayOfMonth, nuevo.amount, nuevo.category, nuevo.isPayment], ['monthly', 2, 1200000, 'Arriendo', true]);

// Con el recordatorio ya creado, el pago que se había unido al habitual ("c:arriendo") lo sigue cubriendo
const remArr = { id: 'arr', userId: 'u', ...nuevo };
s = C.getCommitments([nov, g(1200000, '2026-12-02', 'Otros', 'Transferencia', { isFixed: true, commitmentKey: 'c:arriendo' })], [remArr], [], now);
eq('unido antes del recordatorio sigue pagado', [s.pending.length, s.paid.map(p => p.key)], [0, ['r:arr']]);
eq('con recordatorio ya no propone', C.reminderSuggestion(s), null);

// El valor esperado es el del último pago, no el escrito al crear el recordatorio (factura de Alcanos)
const gas = { id: 'gas', userId: 'u', title: 'Gas panorama', type: 'monthly', dayOfMonth: 20, active: true, kind: 'payment', category: 'Gas natural', merchant: 'Alcanos', amount: 25000 };
s = C.getCommitments([g(17740, '2026-11-18', 'Gas natural', 'Gas panorama', { isFixed: true, merchant: 'Alcanos' })], [gas], [], now);
eq('comercio: toma el último pago', s.pending.map(c => [c.key, c.amount]), [['r:gas', 17740]]);
s = C.getCommitments([g(30000, '2026-11-18', 'Otros', 'Pago', { commitmentKey: 'r:santi' })], [rem], [], now);
eq('unido: toma el último pago', s.pending.map(c => [c.key, c.amount]), [['r:santi', 30000]]);
s = C.getCommitments([], [gas], [], now);
eq('sin pagos: el valor escrito', s.pending.map(c => c.amount), [25000]);
const epmA = { id: 'ea', userId: 'u', title: 'Luz', type: 'monthly', dayOfMonth: 20, active: true, kind: 'payment', category: 'Luz', merchant: 'EPM', amount: 90000 };
const epmB = { id: 'eb', userId: 'u', title: 'Agua', type: 'monthly', dayOfMonth: 20, active: true, kind: 'payment', category: 'Agua', merchant: 'EPM', amount: 40000 };
s = C.getCommitments([g(41000, '2026-11-18', 'Agua', 'Agua', { merchant: 'EPM' })], [epmA, epmB], [], now);
eq('comercio compartido: no mezcla valores', s.pending.find(c => c.key === 'r:ea')?.amount, 90000);
s = C.getCommitments([g(17740, '2026-11-18', 'Gas natural', 'Gas panorama', { isFixed: true, merchant: 'Alcanos' })], [gas], [], now);
eq('guarda el último valor en el recordatorio', s.amountUpdates, [{ id: 'gas', amount: 17740 }]);
s = C.getCommitments([g(25000, '2026-11-18', 'Gas natural', 'Gas panorama', { isFixed: true, merchant: 'Alcanos' })], [gas], [], now);
eq('mismo valor: no guarda nada', s.amountUpdates, []);
s = C.getCommitments([g(41000, '2026-11-18', 'Agua', 'Agua', { merchant: 'EPM' })], [epmA, epmB], [], now);
eq('comercio compartido: no cambia el valor', s.amountUpdates, []);
done();
