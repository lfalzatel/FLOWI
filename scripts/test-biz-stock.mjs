// Prueba de Mi negocio › inventario (lib/bizStock.ts): entradas, ventas, ajustes y avisos.
// Uso: node scripts/test-biz-stock.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const S = await loadTs('lib/bizStock.ts');
const { eq, done } = tester();
const at = new Date('2026-12-09T15:00:00Z');
const tenis = { id: 't', name: 'Tenis', cost: 80000, price: 120000 };

eq('sin inventario', S.stockLevel(tenis), 'none');
const e1 = S.addEntry(tenis, 5, 75000, at, 'Proveedor');
eq('entrada suma y empieza a llevar', e1.stock, 5);
eq('entrada actualiza costo', e1.cost, 75000);
eq('entrada anota movimiento', e1.moves[0], { at: at.toISOString(), kind: 'entrada', qty: 5, cost: 75000, note: 'Proveedor' });
eq('entrada sin costo deja el costo', S.addEntry(e1, 2, null, at).cost, 75000);
eq('entrada de 0 no cambia', S.addEntry(e1, 0, null, at), e1);

const blusa = { id: 'b', name: 'Blusa', cost: 20000, price: 50000 };
const list = [{ ...e1, minStock: 2 }, blusa];
const sold = S.applySale(list, [{ productId: 't', qty: 3 }, { productId: 'b', qty: 1 }], at, 'Ana');
eq('venta resta', sold[0].stock, 2);
eq('venta anota', sold[0].moves[0].qty, -3);
eq('sin inventario no cambia', sold[1], blusa);
eq('queda poco', S.stockLevel(sold[0]), 'low');
eq('agotado', S.stockLevel(S.applySale(sold, [{ productId: 't', qty: 2 }], at)[0]), 'out');
eq('no alcanza', S.shortages(sold, [{ productId: 't', qty: 4 }, { productId: 'b', qty: 9 }]), [{ name: 'Tenis', have: 2, want: 4 }]);

const adj = S.setCount(sold[0], 6, at);
eq('ajuste deja lo contado', adj.stock, 6);
eq('ajuste anota diferencia', adj.moves[0].qty, 4);
eq('ajuste igual no anota', S.setCount(adj, 6, at), adj);
eq('ajuste empieza inventario', S.setCount(blusa, 0, at).stock, 0);

let many = e1; for (let i = 0; i < 40; i++) many = S.addEntry(many, 1, null, at);
eq('guarda solo los últimos', many.moves.length, S.MAX_MOVES);
const back = S.restoreSale(sold, [{ productId: 't', qty: 3 }, { productId: 'b', qty: 1 }], at);
eq('venta borrada devuelve', back[0].stock, 5);
eq('venta borrada anota', [back[0].moves[0].kind, back[0].moves[0].qty, back[0].moves[0].note], ['ajuste', 3, 'Venta borrada']);
eq('venta borrada sin inventario no cambia', back[1], blusa);
eq('valor del inventario', S.stockValue([adj, blusa]), 6 * 75000);
done();
