// Cobro de Premium con Google Play (solo en la app instalada desde Play Store).
// La app de Android trae el puente de cobros de Google (Digital Goods API + Payment Request). Cada
// suscripción de Play Console es un producto con UN solo plan básico, porque el puente compra la
// primera oferta del producto: flowi_premium = anual y flowi_premium_mensual = mensual.
// La compra la confirma el servidor con Google (función playVerificar) antes de activar Premium.
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebase';

export const PLAY_BILLING_METHOD = 'https://play.google.com/billing';

export interface PlayProduct {
  productId: string;
  plan: 'mensual' | 'anual';
  months: number;
}

// Debe coincidir con PLAY_PRODUCTS de functions/index.js y con Play Console
export const PLAY_PRODUCTS: PlayProduct[] = [
  { productId: 'flowi_premium_mensual', plan: 'mensual', months: 1 },
  { productId: 'flowi_premium', plan: 'anual', months: 12 },
];

export interface PlayPrice { productId: string; title: string; price: string }

export type PlayOwned = { itemId: string; purchaseToken: string };

/**
 * Qué pasa si la persona escoge `selected` teniendo ya la suscripción `owned` de Play:
 * - 'buy': no tiene ninguna, compra normal
 * - 'same': ya tiene ese plan (no se deja pagar dos veces)
 * - 'upgrade': de mensual a anual: Google reemplaza la suscripción y descuenta lo que queda del mes
 * - 'downgrade': de anual a mensual: no se cambia ahora (ya pagó el año); se pasa al terminar
 */
export function playChangeKind(owned: string | null | undefined, selected: string): 'buy' | 'same' | 'upgrade' | 'downgrade' {
  const from = PLAY_PRODUCTS.find(p => p.productId === owned);
  const to = PLAY_PRODUCTS.find(p => p.productId === selected);
  if (!from || !to) return 'buy';
  if (from.productId === to.productId) return 'same';
  return to.months > from.months ? 'upgrade' : 'downgrade';
}

/** La suscripción de FLOWI que tiene este celular en Google Play (la más larga si hubiera dos). */
export function ownedPlayPlan(purchases: PlayOwned[]): PlayOwned | null {
  const ours = purchases.filter(p => PLAY_PRODUCTS.some(x => x.productId === p.itemId));
  ours.sort((a, b) => (PLAY_PRODUCTS.find(x => x.productId === b.itemId)!.months) - (PLAY_PRODUCTS.find(x => x.productId === a.itemId)!.months));
  return ours[0] ?? null;
}

type DigitalGoodsService = {
  getDetails: (ids: string[]) => Promise<{ itemId: string; title: string; price: { currency: string; value: string } }[]>;
  listPurchases: () => Promise<PlayOwned[]>;
};

/** El servicio de cobros de Google, o null si esta app no lo tiene (web, PWA o versión vieja de Play). */
export async function getPlayService(): Promise<DigitalGoodsService | null> {
  if (typeof window === 'undefined' || !('getDigitalGoodsService' in window)) return null;
  try {
    return await (window as any).getDigitalGoodsService(PLAY_BILLING_METHOD);
  } catch {
    return null; // la app de Play no trae el puente de cobros (versión anterior a la 1.0.2)
  }
}

/** Precios que muestra Google para cada plan, en la moneda del celular. */
export async function getPlayPrices(service: DigitalGoodsService, locale: string): Promise<PlayPrice[]> {
  const details = await service.getDetails(PLAY_PRODUCTS.map(p => p.productId));
  return details.map(d => ({
    productId: d.itemId,
    title: d.title,
    price: new Intl.NumberFormat(locale, { style: 'currency', currency: d.price.currency, maximumFractionDigits: d.price.currency === 'COP' ? 0 : 2 })
      .format(Number(d.price.value)),
  }));
}

// Identificador de la cuenta que viaja con la compra: el servidor revisa que coincida, así un
// comprobante de compra no sirve para activar Premium en la cuenta de otra persona.
export async function accountTag(uid: string): Promise<string> {
  const data = new TextEncoder().encode(`flowi:${uid}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 64);
}

async function verify(productId: string, purchaseToken: string): Promise<{ premiumUntil: string }> {
  const fn = httpsCallable<{ productId: string; purchaseToken: string }, { premiumUntil: string }>(
    getFunctions(app, 'us-central1'), 'playVerificar');
  return (await fn({ productId, purchaseToken })).data;
}

/**
 * Abre la ventana de pago de Google y, si la persona paga, el servidor confirma la compra y activa
 * Premium. Devuelve la fecha hasta la que queda Premium, o null si la persona cerró el pago.
 */
export async function buyWithPlay(productId: string, uid: string, replace?: PlayOwned | null): Promise<{ premiumUntil: string } | null> {
  const data: Record<string, string> = { sku: productId, obfuscatedAccountId: await accountTag(uid) };
  if (replace) {
    // Cambio de plan: Google reemplaza la suscripción anterior y le abona el tiempo que no ha usado
    data.oldSku = replace.itemId;
    data.purchaseToken = replace.purchaseToken;
    data.replacementMode = 'withTimeProration';
  }
  const request = new PaymentRequest(
    [{ supportedMethods: PLAY_BILLING_METHOD, data }],
    { total: { label: 'Total', amount: { currency: 'USD', value: '0' } } }, // Google muestra el precio real
  );
  let response: PaymentResponse;
  try {
    response = await request.show();
  } catch (e: any) {
    if (e?.name === 'AbortError') return null; // cerró la ventana de pago
    throw e;
  }
  const { purchaseToken } = (response.details || {}) as { purchaseToken?: string };
  if (!purchaseToken) { await response.complete('fail'); throw new Error('Google no devolvió el comprobante de la compra'); }
  try {
    const r = await verify(productId, purchaseToken);
    await response.complete('success');
    return r;
  } catch (e) {
    await response.complete('fail');
    throw e;
  }
}

/**
 * Revisa las suscripciones de Google de este celular y le pide al servidor que las confirme
 * (renovaciones automáticas, o una compra que quedó a medias si se cerró la app).
 */
export async function syncPlayPurchases(service: DigitalGoodsService): Promise<void> {
  const purchases = await service.listPurchases();
  for (const p of purchases) {
    if (!PLAY_PRODUCTS.some(x => x.productId === p.itemId)) continue;
    try { await verify(p.itemId, p.purchaseToken); } catch (e) { console.warn('No se pudo confirmar la suscripción de Google', e); }
  }
}
