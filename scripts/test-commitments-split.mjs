// Prueba de varios compromisos fijos de la misma categoría (tres arriendos) en lib/commitments.ts.
// Uso: node scripts/test-commitments-split.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const C = await loadTs('lib/commitments.ts');
const { eq, done } = tester();
const now = new Date('2026-12-10T12:00:00');
let n = 0;
const g = (amount, when, category, description) => ({ id: `t${n++}`, userId: 'u', type: 'gasto', amount, category, description, isFixed: true, date: new Date(when) });
const nov = [g(1200000, '2026-11-05', 'Arriendo', 'Arriendo apto 101'), g(800000, '2026-11-05', 'Arriendo', 'Arriendo local'), g(500000, '2026-11-06', 'Arriendo', 'Arriendo finca')];
const titles = s => s.pending.map(c => c.title).sort();

// Sin recordatorios: tres compromisos con su nombre y su valor
let s = C.getCommitments(nov, [], [], now);
eq('tres arriendos pendientes', titles(s), ['Arriendo apto 101', 'Arriendo finca', 'Arriendo local']);
eq('cada uno con su valor', s.pending.map(c => c.amount).sort((a, b) => a - b), [500000, 800000, 1200000]);

// Pago uno: los otros dos siguen pendientes
s = C.getCommitments([...nov, g(1200000, '2026-12-05', 'Arriendo', 'Arriendo apto 101')], [], [], now);
eq('pagado el apto, faltan dos', titles(s), ['Arriendo finca', 'Arriendo local']);
eq('uno pagado', s.paid.map(p => p.title), ['Arriendo apto 101']);

// Con UN solo recordatorio "Arriendo": pagar el local no tapa los demás
const rem = { id: 'arr', userId: 'u', title: 'Arriendo', category: 'Arriendo', type: 'monthly', dayOfMonth: 5, active: true, kind: 'payment' };
s = C.getCommitments([...nov, g(800000, '2026-12-05', 'Arriendo', 'Arriendo local')], [rem], [], now);
eq('con un recordatorio: siguen dos pendientes', s.pending.length, 2);
eq('con un recordatorio: uno pagado', s.paid.length, 1);

// Los tres pagados
s = C.getCommitments([...nov, g(1200000, '2026-12-05', 'Arriendo', 'Arriendo apto 101'), g(800000, '2026-12-05', 'Arriendo', 'Arriendo local'), g(500000, '2026-12-06', 'Arriendo', 'Arriendo finca')], [rem], [], now);
eq('los tres pagados', [s.pending.length, s.paid.length], [0, 3]);

// Un solo arriendo con el mismo nombre de siempre: sigue siendo un compromiso
s = C.getCommitments([g(1200000, '2026-11-05', 'Arriendo', 'Arriendo')], [], [], now);
eq('un solo arriendo', s.pending.length, 1);
// Claro: tres líneas con tres recordatorios (como ya funcionaba)
const claroNov = [g(90000, '2026-11-10', 'Internet', 'Claro hogar'), g(55000, '2026-11-12', 'Internet', 'Claro celular'), g(70000, '2026-11-15', 'Internet', 'Claro panorama')];
const r = (id, title, day) => ({ id, userId: 'u', title, category: 'Internet', type: 'monthly', dayOfMonth: day, active: true, kind: 'payment' });
const claroRems = [r('c1', 'Claro hogar', 10), r('c2', 'Claro celular', 12), r('c3', 'Claro panorama', 15)];
s = C.getCommitments(claroNov, claroRems, [], now);
eq('Claro: tres pendientes con su valor', s.pending.map(c => `${c.title}:${c.amount}`).sort(), ['Claro celular:55000', 'Claro hogar:90000', 'Claro panorama:70000']);
s = C.getCommitments([...claroNov, g(55000, '2026-12-02', 'Internet', 'Claro celular')], claroRems, [], now);
eq('Claro: pagado el celular, faltan dos', titles(s), ['Claro hogar', 'Claro panorama']);
// Caso de Luis: un recordatorio "Arriendo"; la matrícula (UNADE) ya cubre el arriendo y luego se marca
// como fijo otro arriendo distinto (transferencia a Viviana, 37.500): no debe reemplazar al primero
const remA = { id: 'arrL', userId: 'u', title: 'Arriendo', category: 'Arriendo', type: 'monthly', dayOfMonth: 1, active: true, kind: 'payment' };
const unade = g(1500000, '2026-12-01T09:00:00', 'Arriendo', 'Matrícula UNADE');
const vivi = g(37500, '2026-12-08T18:00:00', 'Arriendo', 'Transferencia a Viviana');
const prev = [g(1500000, '2026-11-01T12:00:00', 'Arriendo', 'Matrícula UNADE')];
s = C.getCommitments([...prev, unade], [remA], [], now);
eq('antes: el arriendo lo cubre la matrícula', s.paid.map(p => `${p.title}:${p.amount}`), ['Arriendo:1500000']);
s = C.getCommitments([vivi, unade, ...prev], [remA], [], now); // como en la app: lo más reciente primero
eq('después: el arriendo sigue cubierto por la matrícula', s.paid.find(p => p.key === 'r:arrL')?.amount, 1500000);
eq('después: el de Viviana aparece aparte', s.paid.some(p => p.title === 'Transferencia a Viviana' && p.amount === 37500), true);
eq('después: no lo toma como pago repetido', s.paid.every(p => !p.repeats), true);
eq('después: nada pendiente', s.pending.length, 0);
// Sin pago del mes pasado (recordatorio sin valor): se queda con el primero del mes, no con el último
s = C.getCommitments([vivi, unade], [remA], [], now);
eq('sin mes pasado: el arriendo es la matrícula', s.paid.find(p => p.key === 'r:arrL')?.amount, 1500000);
eq('sin mes pasado: Viviana aparte', s.paid.some(p => p.title === 'Transferencia a Viviana'), true);
// Un pago repetido de verdad (mismo valor) sí se avisa
const dup = g(1500000, '2026-12-03', 'Arriendo', 'Arriendo');
s = C.getCommitments([...prev, unade, dup], [remA], [], now);
eq('repetido de verdad se avisa', !!s.paid.find(p => p.key === 'r:arrL')?.repeats, true);
done();
