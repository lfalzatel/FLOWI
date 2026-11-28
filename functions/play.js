// Suscripciones de Google Play (app de Play Store). La app manda el comprobante de compra
// (purchaseToken); aquí se le pregunta a Google si es válido, se revisa que sea de esta persona y
// se activa Premium hasta la fecha en que vence lo que pagó. Luego se confirma la compra a Google
// (si no se confirma en 3 días, Google la devuelve).
// La cuenta de servicio de las funciones necesita permiso en Play Console (Usuarios y permisos →
// "Ver datos financieros" y "Gestionar pedidos y suscripciones").
const crypto = require('crypto');

const PACKAGE = 'com.flowi.gastos';
// Debe coincidir con lib/playBilling.ts y con Play Console (un plan básico por producto)
const PLAY_PRODUCTS = {
  flowi_premium_mensual: { plan: 'mensual', months: 1 },
  flowi_premium: { plan: 'anual', months: 12 },
};

const ACTIVE_STATES = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'];

/** Mismo identificador que arma la app (lib/playBilling.ts accountTag). */
function accountTag(uid) {
  return crypto.createHash('sha256').update(`flowi:${uid}`).digest('hex').slice(0, 64);
}

/** Nombre del documento del pago: el token es largo, se guarda su huella. */
function paymentId(purchaseToken) {
  return `play_${crypto.createHash('sha256').update(purchaseToken).digest('hex').slice(0, 40)}`;
}

/**
 * Revisa la respuesta de Google (purchases.subscriptionsv2.get) para esta persona y este producto.
 * Devuelve { ok: true, until, needsAck } o { ok: false, reason }.
 */
function checkSubscription(sub, { uid, productId }) {
  if (!sub) return { ok: false, reason: 'sin-datos' };
  if (!ACTIVE_STATES.includes(sub.subscriptionState)) return { ok: false, reason: `estado ${sub.subscriptionState}` };
  const item = (sub.lineItems || []).find(li => li.productId === productId);
  if (!item || !item.expiryTime) return { ok: false, reason: 'producto distinto' };
  const tag = sub.externalAccountIdentifiers?.obfuscatedExternalAccountId;
  if (tag && tag !== accountTag(uid)) return { ok: false, reason: 'otra cuenta' };
  const until = new Date(item.expiryTime);
  if (isNaN(until.getTime())) return { ok: false, reason: 'fecha inválida' };
  return { ok: true, until, needsAck: sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING' };
}

/** Premium queda hasta la fecha más lejana entre lo que ya tenía y lo que pagó en Google. */
function laterOf(current, until) {
  return current && current > until ? current : until;
}

module.exports = { PACKAGE, PLAY_PRODUCTS, accountTag, paymentId, checkSubscription, laterOf };
