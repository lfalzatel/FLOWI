// Mi negocio › Descargar en Excel: productos e inventario, movimientos de inventario, ventas, entregas y
// gastos del negocio, cada uno en su hoja. Lógica pura (se prueba en scripts/test-biz-export.mjs); el archivo
// lo arma components/business/BizExportButton.tsx con la librería xlsx. Descargar siempre es gratis.
import type { BizProduct } from './bizProducts';
import type { Transaction } from './firestore';
import type { Delivery } from './bizDelivery';

type Tr = (s: string) => string;
export type Row = Record<string, string | number>;
export interface Sheet { name: string; rows: Row[] }

const toDate = (v: any): Date => (v?.toDate ? v.toDate() : new Date(v));
const pad = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

const STATUS: Record<Delivery['status'], string> = { pendiente: 'Pendiente', en_camino: 'En camino', entregado: 'Entregado', cancelado: 'Cancelado' };
const MOVE: Record<string, string> = { entrada: 'Entrada', venta: 'Venta', ajuste: 'Ajuste' };

export function businessSheets(products: BizProduct[], txs: Transaction[], tr: Tr = s => s): Sheet[] {
  const sorted = [...txs].sort((a, b) => toDate(a.date).getTime() - toDate(b.date).getTime());
  const sales = sorted.filter(t => t.type === 'ingreso');
  const costsBySale = new Map<string, number>();
  for (const t of sorted) if (t.type === 'gasto' && t.saleId) costsBySale.set(t.saleId, (costsBySale.get(t.saleId) || 0) + t.amount);

  const productRows: Row[] = products.map(p => ({
    [tr('Producto')]: p.name,
    [tr('Me cuesta')]: p.cost || 0,
    [tr('Precio al detal')]: p.price || 0,
    [tr('Precio al por mayor')]: p.wholesale || '',
    [tr('Ganancia por unidad')]: r2((p.price || 0) - (p.cost || 0)),
    [tr('Unidades que hay')]: typeof p.stock === 'number' ? p.stock : '',
    [tr('Valor del inventario')]: typeof p.stock === 'number' ? r2(Math.max(0, p.stock) * (p.cost || 0)) : '',
  }));

  const moveRows: Row[] = products
    .flatMap(p => (p.moves || []).map(m => ({ p, m })))
    .sort((a, b) => a.m.at.localeCompare(b.m.at))
    .map(({ p, m }) => ({
      [tr('Fecha')]: day(new Date(m.at)),
      [tr('Producto')]: p.name,
      [tr('Tipo')]: tr(MOVE[m.kind] || m.kind),
      [tr('Unidades')]: m.qty,
      [tr('Costo por unidad')]: m.cost ?? '',
      [tr('Nota')]: m.note || '',
    }));

  const saleRows: Row[] = sales.map(s => {
    const itemsCost = (s.saleItems || []).reduce((a, i) => a + i.qty * i.cost, 0);
    const cost = itemsCost + (s.saleId ? costsBySale.get(s.saleId) || 0 : 0);
    return {
      [tr('Fecha')]: day(toDate(s.date)),
      [tr('Descripción')]: s.description || s.category,
      [tr('Cliente')]: s.delivery?.customer || '',
      [tr('Valor')]: s.amount,
      [tr('Costos')]: r2(cost),
      [tr('Ganancia')]: r2(s.amount - cost),
      [tr('Medio de pago')]: s.paymentMethod || '',
    };
  });

  const deliveryRows: Row[] = sales.filter(s => s.delivery).map(s => {
    const d = s.delivery!;
    return {
      [tr('Fecha de la venta')]: day(toDate(s.date)),
      [tr('Cliente')]: d.customer || '',
      [tr('Celular')]: d.phone || '',
      [tr('Dirección')]: d.address || '',
      [tr('Día de entrega')]: d.when,
      [tr('Estado')]: tr(STATUS[d.status]),
      [tr('Envío cobrado')]: d.fee || 0,
      [tr('Mensajero')]: d.cost || 0,
      [tr('Quién lo lleva')]: d.courier || '',
      [tr('Entregado el')]: d.deliveredAt ? day(new Date(d.deliveredAt)) : '',
      [tr('Valor de la venta')]: s.amount,
    };
  });

  const expenseRows: Row[] = sorted.filter(t => t.type === 'gasto').map(t => ({
    [tr('Fecha')]: day(toDate(t.date)),
    [tr('Categoría')]: t.category,
    [tr('Descripción')]: t.description || '',
    [tr('Valor')]: t.amount,
    [tr('Medio de pago')]: t.paymentMethod || '',
  }));

  return [
    { name: tr('Productos'), rows: productRows },
    { name: tr('Inventario'), rows: moveRows },
    { name: tr('Ventas'), rows: saleRows },
    { name: tr('Entregas'), rows: deliveryRows },
    { name: tr('Gastos'), rows: expenseRows },
  ].filter(s => s.rows.length > 0);
}

/** Nombre del archivo: flowi-<negocio>-<fecha>.xlsx, sin tildes ni símbolos. */
export const exportFileName = (bizName: string, now = new Date()) =>
  `flowi-${(bizName || 'negocio').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'negocio'}-${day(now)}.xlsx`;
