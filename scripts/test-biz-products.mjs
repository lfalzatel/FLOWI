// Prueba de Mi negocio › productos (lib/bizProducts.ts): margen y ganancia por producto.
// Uso: node scripts/test-biz-products.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const B = await loadTs('lib/bizProducts.ts');
const { eq, done } = tester();
const tenis = { cost: 80000, price: 120000 };

eq('ganancia por unidad', B.productMargin(tenis), { profit: 40000, pct: 33 });
eq('sobre el costo', B.markupPct(tenis), 50);
eq('sin precio', B.productMargin({ cost: 1000, price: 0 }), { profit: -1000, pct: 0 });

const items = [
  { productId: 't', name: 'Tenis', qty: 2, price: 120000, cost: 80000 },
  { productId: 'b', name: 'Blusa', qty: 1, price: 50000, cost: 20000 },
];
eq('total de la venta', B.saleItemsTotal(items), 290000);
eq('costo de la venta', B.saleItemsCost(items), 180000);
eq('descripción', B.saleDescription(items), '2 × Tenis, 1 × Blusa');

const stats = B.productStats([
  { type: 'ingreso', saleItems: items },
  { type: 'ingreso', saleItems: [{ productId: 't', name: 'Tenis', qty: 1, price: 100000, cost: 80000 }] },
  { type: 'gasto', saleItems: items },
  { type: 'ingreso' },
]);
eq('por producto, el que más deja primero', stats.map(s => [s.name, s.units, s.profit, s.pct]), [['Tenis', 3, 100000, 29], ['Blusa', 1, 30000, 60]]);
// Ganancia del mes: con Mis productos resta el costo de lo vendido y la compra de mercancía queda aparte
const N = await loadTs('lib/business.ts');
const d = new Date();
const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const tx = [
  { type: 'ingreso', amount: 240000, category: 'Venta de calzado', date: d, business: true, saleItems: [{ productId: 't', name: 'Tenis', qty: 2, price: 120000, cost: 80000 }] },
  { type: 'gasto', amount: 400000, category: 'Compra de calzado para vender', date: d, business: true },
  { type: 'gasto', amount: 20000, category: 'Envíos a clientes', date: d, business: true },
];
const mm = N.businessMonth(tx, mes);
eq('ganancia con costo de lo vendido', [mm.sales, mm.cogs, mm.costs, mm.profit, mm.stockBought], [240000, 160000, 180000, 60000, 400000]);
const sinProductos = N.businessMonth(tx.slice(1).concat([{ type: 'ingreso', amount: 240000, category: 'Venta', date: d, business: true }]), mes);
eq('sin Mis productos: como antes', [sinProductos.costs, sinProductos.profit, sinProductos.stockBought], [420000, -180000, 0]);
done();
