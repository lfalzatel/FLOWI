// Prueba de Mi negocio › Descargar en Excel (lib/bizExport.ts).
// Uso: node scripts/test-biz-export.mjs   (sale con código 1 si alguna falla)
import { loadTs, tester } from './lib/load-ts.mjs';

const X = await loadTs('lib/bizExport.ts');
const { eq, done } = tester();

const products = [
  { id: 't', name: 'Tenis', cost: 80000, price: 120000, wholesale: 100000, stock: 3, moves: [
    { at: '2026-12-05T10:00:00Z', kind: 'venta', qty: -2, note: 'Ana' },
    { at: '2026-12-01T10:00:00Z', kind: 'entrada', qty: 5, cost: 80000 },
  ] },
  { id: 'b', name: 'Blusa', cost: 20000, price: 50000 },
];
const txs = [
  { type: 'ingreso', amount: 248000, date: new Date(2026, 11, 5), description: '2 × Tenis', category: 'Venta', paymentMethod: 'Nequi', saleId: 'v1',
    saleItems: [{ productId: 't', name: 'Tenis', qty: 2, price: 120000, cost: 80000 }],
    delivery: { status: 'entregado', when: '2026-12-06', customer: 'Ana', address: 'Cra 1', fee: 8000, cost: 7000, deliveredAt: '2026-12-06T15:00:00Z' } },
  { type: 'gasto', amount: 7000, date: new Date(2026, 11, 6), description: 'Envío · Ana', category: 'Envíos a clientes', saleId: 'v1', paymentMethod: 'Efectivo' },
  { type: 'gasto', amount: 400000, date: new Date(2026, 11, 1), description: 'Entrada: 5 × Tenis', category: 'Inventario' },
];
const sheets = X.businessSheets(products, txs);
eq('hojas', sheets.map(s => s.name), ['Productos', 'Inventario', 'Ventas', 'Entregas', 'Gastos']);
eq('producto', sheets[0].rows[0], { Producto: 'Tenis', 'Me cuesta': 80000, 'Precio al detal': 120000, 'Precio al por mayor': 100000, 'Ganancia por unidad': 40000, 'Unidades que hay': 3, 'Valor del inventario': 240000 });
eq('sin inventario vacío', sheets[0].rows[1]['Unidades que hay'], '');
eq('movimientos en orden', sheets[1].rows.map(r => r.Tipo), ['Entrada', 'Venta']);
eq('venta con su ganancia', [sheets[2].rows[0].Costos, sheets[2].rows[0].Ganancia], [167000, 81000]);
eq('entrega', [sheets[3].rows[0].Estado, sheets[3].rows[0]['Entregado el']], ['Entregado', '2026-12-06']);
eq('gastos en orden', sheets[4].rows.map(r => r.Valor), [400000, 7000]);
eq('sin datos, sin hojas', X.businessSheets([], []), []);
eq('nombre', X.exportFileName('Tienda Ánima', new Date(2026, 11, 9)), 'flowi-tienda-anima-2026-12-09.xlsx');
done();
