// Prueba de categorías por país y por tipo de negocio (lib/categories.ts).
// Uso: node scripts/test-categories-region.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const C = await loadTs('lib/categories.ts');
const { eq, done } = tester();
const find = l => C.BASE_CATEGORY_DEFS.find(c => c.label === l);
const avail = (l, lang, biz) => C.categoryAvailable(find(l), lang, biz);

eq('Prima en Colombia', avail('Prima', 'es'), true);
eq('Prima no en España', avail('Prima', 'es-ES'), false);
eq('Paga extra en España', avail('Paga extra', 'es-ES'), true);
eq('Paga extra no en Colombia', avail('Paga extra', 'es'), false);
eq('Subsidio de Navidad en Portugal', avail('Subsidio de Navidad', 'pt'), true);
eq('Sueldo en todos', ['es', 'es-ES', 'en', 'pt'].every(l => avail('Sueldo', l)), true);
eq('Venta de licores escondida sin negocio', avail('Venta de licores', 'es'), false);
eq('Venta de licores con licorera', avail('Venta de licores', 'es', ['licores']), true);
eq('Etiquetas únicas', new Set(C.BASE_CATEGORY_DEFS.map(c => `${c.type}|${c.label}`)).size, C.BASE_CATEGORY_DEFS.length);
eq('Cada ingreso con tipo de renta', C.INCOME_CATEGORY_DEFS.every(c => !!c.tax), true);
eq('Cada tipo de negocio con ventas y costos', C.BUSINESS_TYPES.every(b =>
  C.BUSINESS_CATEGORY_DEFS.some(c => c.biz === b.id && c.type === 'ingreso') && C.BUSINESS_CATEGORY_DEFS.some(c => c.biz === b.id && c.type === 'gasto')), true);
done();
