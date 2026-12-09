// Mi negocio › Entregas: ventas que hay que llevarle al cliente (mensajería o domicilio).
// La entrega va dentro de la venta (Transaction.delivery). Lo que cobra el mensajero se anota como gasto
// del negocio "Envíos a clientes" con el mismo saleId cuando se marca Entregado, así la ganancia de esa
// venta y la plata de las cuentas cuadran solas (lib/business.ts → salesWithCosts).

export type DeliveryStatus = 'pendiente' | 'en_camino' | 'entregado' | 'cancelado';

export interface Delivery {
  status: DeliveryStatus;
  customer?: string;
  phone?: string;
  address?: string;
  when: string;          // día de entrega (YYYY-MM-DD)
  fee?: number;          // lo que se le cobró al cliente por el envío (ya va dentro del valor de la venta)
  cost?: number;         // lo que cobra el mensajero
  courier?: string;      // quién lo lleva
  deliveredAt?: string;  // ISO
  costTxId?: string;     // gasto del envío ya anotado
}

export const DELIVERY_STATUS: { id: DeliveryStatus; label: string; icon: string }[] = [
  { id: 'pendiente', label: 'Pendiente', icon: '🕒' },
  { id: 'en_camino', label: 'En camino', icon: '🛵' },
  { id: 'entregado', label: 'Entregado', icon: '✅' },
  { id: 'cancelado', label: 'Cancelado', icon: '✖️' },
];

export const isOpenDelivery = (d?: Delivery | null) => !!d && (d.status === 'pendiente' || d.status === 'en_camino');

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Entregas por hacer (las más próximas primero) y cuántas están atrasadas. */
export function openDeliveries<T extends { delivery?: Delivery | null }>(list: T[], today: Date): { items: T[]; late: number } {
  const t = dayKey(today);
  const items = list.filter(x => isOpenDelivery(x.delivery)).sort((a, b) => a.delivery!.when.localeCompare(b.delivery!.when));
  return { items, late: items.filter(x => x.delivery!.when < t).length };
}

/** ¿Hay que anotar ya el gasto del mensajero? (al pasar a Entregado, una sola vez). */
export const needsCostTx = (d: Delivery) => d.status === 'entregado' && (d.cost || 0) > 0 && !d.costTxId;

/** Enlace de WhatsApp al cliente (Colombia por defecto si el número no trae indicativo). */
export function waLink(phone: string, text: string): string | null {
  let n = (phone || '').replace(/[^0-9+]/g, '');
  if (!n) return null;
  if (n.startsWith('+')) n = n.slice(1);
  else if (n.length === 10 && n.startsWith('3')) n = '57' + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}
