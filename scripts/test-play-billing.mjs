// Prueba de la revisión de suscripciones de Google Play del servidor (functions/play.js).
// Uso: node scripts/test-play-billing.mjs   (sale con código 1 si alguna falla)
import { createRequire } from 'node:module';
import { loadTs, tester } from './lib/load-ts.mjs';

const require = createRequire(import.meta.url);
const P = require('../functions/play.js');
const { eq, done } = tester();

const uid = 'abc123';
const sub = (extra = {}) => ({
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  lineItems: [{ productId: 'flowi_premium', expiryTime: '2026-12-28T15:00:00Z' }],
  externalAccountIdentifiers: { obfuscatedExternalAccountId: P.accountTag(uid) },
  ...extra,
});

let r = P.checkSubscription(sub(), { uid, productId: 'flowi_premium' });
eq('activa y de la persona', r.ok, true);
eq('vence cuando dice Google', r.until.toISOString(), '2026-12-28T15:00:00.000Z');
eq('pide confirmar', r.needsAck, true);

eq('ya confirmada', P.checkSubscription(sub({ acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' }), { uid, productId: 'flowi_premium' }).needsAck, false);
eq('en periodo de gracia sirve', P.checkSubscription(sub({ subscriptionState: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' }), { uid, productId: 'flowi_premium' }).ok, true);
eq('vencida no sirve', P.checkSubscription(sub({ subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED' }), { uid, productId: 'flowi_premium' }).ok, false);
eq('pendiente de pago no sirve', P.checkSubscription(sub({ subscriptionState: 'SUBSCRIPTION_STATE_PENDING' }), { uid, productId: 'flowi_premium' }).ok, false);
eq('otro producto no sirve', P.checkSubscription(sub(), { uid, productId: 'flowi_premium_mensual' }).ok, false);
eq('de otra cuenta no sirve', P.checkSubscription(sub(), { uid: 'otra', productId: 'flowi_premium' }).reason, 'otra cuenta');
eq('sin datos', P.checkSubscription(null, { uid, productId: 'flowi_premium' }).ok, false);

// El identificador es el mismo que arma la app (SHA-256 de "flowi:<uid>")
eq('identificador de cuenta', P.accountTag('x').length, 64);
eq('huella del token estable', P.paymentId('token-1'), P.paymentId('token-1'));

// Premium queda hasta la fecha más lejana
const a = new Date('2027-01-10'), b = new Date('2026-12-28');
eq('no acorta un Premium más largo', P.laterOf(a, b), a);
eq('alarga si Google da más', P.laterOf(b, a), a);
eq('sin Premium previo', P.laterOf(null, b), b);

// Cambio de plan en la app (lib/playBilling.ts)
const L = await loadTs('lib/playBilling.ts');
eq('sin plan: compra', L.playChangeKind(null, 'flowi_premium'), 'buy');
eq('mismo plan: no se paga dos veces', L.playChangeKind('flowi_premium', 'flowi_premium'), 'same');
eq('mensual a anual: cambio', L.playChangeKind('flowi_premium_mensual', 'flowi_premium'), 'upgrade');
eq('anual a mensual: al terminar el año', L.playChangeKind('flowi_premium', 'flowi_premium_mensual'), 'downgrade');
eq('plan del celular: el más largo', L.ownedPlayPlan([{ itemId: 'otra_cosa', purchaseToken: 'x' }, { itemId: 'flowi_premium_mensual', purchaseToken: 'm' }, { itemId: 'flowi_premium', purchaseToken: 'a' }])?.purchaseToken, 'a');
eq('sin suscripción', L.ownedPlayPlan([]), null);

done();
