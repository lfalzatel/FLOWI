// Servidor de pagos de FLOWI (Firebase Functions, Node 22).
//  - wompiFirma: la app pide pagar un plan; aquí se arma la referencia y la firma de integridad
//    (el secreto nunca sale del servidor) y se anota el pago como pendiente.
//  - wompiEventos: Wompi avisa el resultado del pago. Se verifica la firma del aviso con el
//    secreto de eventos y, si el pago quedó APROBADO por el valor exacto, se activa Premium.
const crypto = require('crypto');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret, defineString } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

const WOMPI_INTEGRITY = defineSecret('WOMPI_INTEGRITY');
const WOMPI_EVENTS = defineSecret('WOMPI_EVENTS');
const WOMPI_PUBLIC_KEY = defineString('WOMPI_PUBLIC_KEY');
const APP_URL = defineString('APP_URL', { default: 'https://flowi-9af82.web.app' });

// Deben coincidir con lib/plans.ts
const PLANS = {
  mensual: { months: 1, price: 5000 },
  trimestral: { months: 3, price: 14000 },
  anual: { months: 12, price: 50000 },
};

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

exports.wompiFirma = onCall({ secrets: [WOMPI_INTEGRITY], region: 'us-central1' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión para pagar.');
  const planId = String(req.data?.plan || '');
  const plan = PLANS[planId];
  if (!plan) throw new HttpsError('invalid-argument', 'Plan no válido.');

  const uid = req.auth.uid;
  const reference = `FLW-${uid}-${planId}-${Date.now()}`;
  const amountInCents = plan.price * 100;
  const currency = 'COP';
  const signature = sha256(`${reference}${amountInCents}${currency}${WOMPI_INTEGRITY.value()}`);

  await db.collection('fl_payments').doc(reference).set({
    userId: uid, plan: planId, months: plan.months, amountInCents, currency,
    status: 'PENDING', createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return {
    reference, amountInCents, currency, signature,
    publicKey: WOMPI_PUBLIC_KEY.value(),
    redirectUrl: `${returnOrigin(req.data?.origin)}/planes`,
  };
});

// Al terminar de pagar, Wompi devuelve a la dirección desde la que se pagó (la vieja o la nueva,
// así nadie aterriza en un sitio donde no tiene la sesión abierta). Solo direcciones de FLOWI.
function returnOrigin(origin) {
  const allowed = [APP_URL.value(), 'https://flowi-9af82.web.app', 'https://flowi-gastos.web.app'];
  return allowed.includes(String(origin || '')) ? String(origin) : APP_URL.value();
}

// Lee "transaction.id" dentro de body.data
const pick = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

// Aplica el resultado de una transacción de Wompi a su pago y, si quedó APROBADA por el valor
// exacto, suma los meses de Premium. Sirve para el aviso de Wompi y para la confirmación desde la app.
async function applyTransaction(tx) {
  const payRef = db.collection('fl_payments').doc(String(tx.reference));
  return db.runTransaction(async (t) => {
    const pay = await t.get(payRef);
    if (!pay.exists) { logger.warn('Pago desconocido', { reference: tx.reference }); return null; }
    const p = pay.data();
    if (p.status === 'APPROVED') return p; // ya se procesó (Wompi puede repetir el aviso)

    const update = { status: tx.status, wompiId: tx.id || null, updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (tx.status !== 'APPROVED') { t.update(payRef, update); return { ...p, ...update }; }
    if (Number(tx.amount_in_cents) !== p.amountInCents || tx.currency !== p.currency) {
      logger.error('Valor del pago no coincide', { reference: tx.reference, amount: tx.amount_in_cents });
      t.update(payRef, { ...update, status: 'AMOUNT_MISMATCH' });
      return null;
    }

    // Premium se suma al tiempo que ya tenga (renovar antes no hace perder días)
    const userRef = db.collection('users').doc(p.userId);
    const user = await t.get(userRef);
    const now = new Date();
    const current = user.exists && user.data().premiumUntil ? user.data().premiumUntil.toDate() : null;
    const from = current && current > now ? current : now;
    const until = new Date(from);
    until.setMonth(until.getMonth() + p.months);

    t.set(userRef, { premiumUntil: admin.firestore.Timestamp.fromDate(until), plan: p.plan }, { merge: true });
    t.update(payRef, { ...update, premiumUntil: admin.firestore.Timestamp.fromDate(until) });
    return { ...p, ...update };
  });
}

// Respaldo del aviso: al terminar el pago, la app pide confirmar la transacción. El servidor la
// consulta directamente a Wompi (no confía en lo que diga la app) y la aplica.
exports.wompiConfirmar = onCall({ region: 'us-central1' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión.');
  const id = String(req.data?.id || '');
  if (!/^[\w-]{5,80}$/.test(id)) throw new HttpsError('invalid-argument', 'Transacción no válida.');
  const base = WOMPI_PUBLIC_KEY.value().startsWith('pub_test_') ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
  const r = await fetch(`${base}/transactions/${encodeURIComponent(id)}`);
  if (!r.ok) throw new HttpsError('not-found', 'Wompi no encontró la transacción.');
  const tx = (await r.json())?.data;
  if (!tx?.reference || !String(tx.reference).startsWith(`FLW-${req.auth.uid}-`)) {
    throw new HttpsError('permission-denied', 'Esta transacción no es tuya.');
  }
  const p = await applyTransaction(tx);
  return { status: p?.status || tx.status };
});

exports.wompiEventos = onRequest({ secrets: [WOMPI_EVENTS], region: 'us-central1' }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Método no permitido'); return; }
  const body = req.body || {};
  const props = body.signature?.properties;
  const checksum = String(body.signature?.checksum || '').toLowerCase();
  if (!Array.isArray(props) || !checksum || body.timestamp == null) { res.status(400).send('Aviso incompleto'); return; }

  const concat = props.map(p => String(pick(body.data, p) ?? '')).join('') + body.timestamp + WOMPI_EVENTS.value();
  const expected = sha256(concat);
  if (expected.length !== checksum.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(checksum))) {
    logger.warn('Aviso de Wompi con firma inválida');
    res.status(401).send('Firma inválida');
    return;
  }

  const tx = body.data?.transaction;
  if (body.event !== 'transaction.updated' || !tx?.reference) { res.status(200).send('ok'); return; }

  try {
    await applyTransaction(tx);
    res.status(200).send('ok');
  } catch (e) {
    logger.error('Error procesando aviso de Wompi', e);
    res.status(500).send('error'); // Wompi reintenta
  }
});

// ── Pagos internacionales con Paddle (fuera de Colombia, en euros o dólares) ──────────────────────
// Paddle es el revendedor: cobra (tarjeta, PayPal, Apple/Google Pay), maneja el IVA y paga a FLOWI.
// La app abre el pago con custom_data { uid }; Paddle avisa aquí "transaction.completed" con una firma
// (PADDLE_WEBHOOK_SECRET). Se verifica la firma, se mira qué precio se pagó y se suma Premium.
// Se activa solo cuando existe la cuenta de Paddle: PADDLE_ENABLED=1 en functions/.env y el secreto
// PADDLE_WEBHOOK_SECRET guardado (firebase functions:secrets:set PADDLE_WEBHOOK_SECRET). Mientras tanto
// no se declara, para que desplegar las demás funciones no pida un secreto que todavía no existe.
const { verifyPaddleSignature, planFromTransaction, extendUntil } = require('./paddle');
if (process.env.PADDLE_ENABLED === '1') {
const PADDLE_WEBHOOK_SECRET = defineSecret('PADDLE_WEBHOOK_SECRET');
const PADDLE_PRICE_MENSUAL = defineString('PADDLE_PRICE_MENSUAL', { default: '' });
const PADDLE_PRICE_ANUAL = defineString('PADDLE_PRICE_ANUAL', { default: '' });

exports.paddleEventos = onRequest({ secrets: [PADDLE_WEBHOOK_SECRET], region: 'us-central1' }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Método no permitido'); return; }
  if (!verifyPaddleSignature(req.get('paddle-signature'), req.rawBody, PADDLE_WEBHOOK_SECRET.value())) {
    logger.warn('Aviso de Paddle con firma inválida');
    res.status(401).send('Firma inválida');
    return;
  }
  const body = req.body || {};
  if (body.event_type !== 'transaction.completed') { res.status(200).send('ok'); return; }
  const data = body.data || {};
  const uid = String(data.custom_data?.uid || '');
  const bought = planFromTransaction(data, { mensual: PADDLE_PRICE_MENSUAL.value(), anual: PADDLE_PRICE_ANUAL.value() });
  if (!data.id || !uid || !bought) {
    logger.error('Pago de Paddle sin persona o con un precio desconocido', { id: data.id, uid, price: data.items?.[0]?.price?.id });
    res.status(200).send('ok'); // no se reintenta: no hay nada que activar
    return;
  }

  try {
    const payRef = db.collection('fl_payments').doc(`paddle_${data.id}`);
    const userRef = db.collection('users').doc(uid);
    await db.runTransaction(async (t) => {
      const pay = await t.get(payRef);
      if (pay.exists && pay.data().status === 'APPROVED') return; // Paddle puede repetir el aviso
      const user = await t.get(userRef);
      if (!user.exists) { logger.error('Pago de Paddle para una persona que no existe', { uid, id: data.id }); return; }
      const current = user.data().premiumUntil ? user.data().premiumUntil.toDate() : null;
      const until = extendUntil(current, bought.months);
      t.set(userRef, { premiumUntil: admin.firestore.Timestamp.fromDate(until), plan: bought.plan }, { merge: true });
      t.set(payRef, {
        userId: uid, plan: bought.plan, months: bought.months, provider: 'paddle', paddleId: data.id,
        currency: data.currency_code || null, total: data.details?.totals?.grand_total || null,
        status: 'APPROVED', premiumUntil: admin.firestore.Timestamp.fromDate(until),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });
    res.status(200).send('ok');
  } catch (e) {
    logger.error('Error procesando aviso de Paddle', e);
    res.status(500).send('error'); // Paddle reintenta
  }
});
} // fin de PADDLE_ENABLED

// Suscripción de Google Play (app de Play Store): la app manda el comprobante de compra y aquí se
// confirma con Google antes de activar Premium (ver functions/play.js).
const play = require('./play');
let playAuth = null; // se crea al primer uso (cargar la librería al arrancar demora el despliegue)
const playClient = () => {
  if (!playAuth) {
    const { GoogleAuth } = require('google-auth-library');
    playAuth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] });
  }
  return playAuth.getClient();
};
const PLAY_API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${play.PACKAGE}/purchases`;

exports.playVerificar = onCall({ region: 'us-central1' }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Inicia sesión para activar Premium.');
  const productId = String(req.data?.productId || '');
  const purchaseToken = String(req.data?.purchaseToken || '');
  const product = play.PLAY_PRODUCTS[productId];
  if (!product || !purchaseToken || purchaseToken.length > 4096) throw new HttpsError('invalid-argument', 'Compra no válida.');

  const client = await playClient();
  let sub;
  try {
    sub = (await client.request({ url: `${PLAY_API}/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}` })).data;
  } catch (e) {
    logger.error('Google Play no confirmó la compra', { uid, productId, status: e?.response?.status, error: e?.response?.data || String(e) });
    throw new HttpsError('unavailable', 'No pudimos confirmar la compra con Google. Intenta de nuevo en unos minutos.');
  }
  const check = play.checkSubscription(sub, { uid, productId });
  if (!check.ok) {
    logger.warn('Compra de Google Play rechazada', { uid, productId, reason: check.reason });
    throw new HttpsError('failed-precondition', 'Esta compra no está activa o no es de tu cuenta.');
  }

  const payRef = db.collection('fl_payments').doc(play.paymentId(purchaseToken));
  const userRef = db.collection('users').doc(uid);
  const until = await db.runTransaction(async (t) => {
    const pay = await t.get(payRef);
    if (pay.exists && pay.data().userId !== uid) throw new HttpsError('permission-denied', 'Esta compra pertenece a otra cuenta.');
    const user = await t.get(userRef);
    const current = user.exists && user.data().premiumUntil ? user.data().premiumUntil.toDate() : null;
    const newUntil = play.laterOf(current, check.until);
    t.set(userRef, { premiumUntil: admin.firestore.Timestamp.fromDate(newUntil), plan: product.plan }, { merge: true });
    t.set(payRef, {
      userId: uid, plan: product.plan, months: product.months, provider: 'google_play', productId,
      orderId: sub.latestOrderId || null, status: 'APPROVED', state: sub.subscriptionState,
      premiumUntil: admin.firestore.Timestamp.fromDate(check.until),
      ...(pay.exists ? { updatedAt: admin.firestore.FieldValue.serverTimestamp() } : { createdAt: admin.firestore.FieldValue.serverTimestamp() }),
    }, { merge: true });
    return newUntil;
  });

  if (check.needsAck) {
    try {
      await client.request({ url: `${PLAY_API}/subscriptions/${productId}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`, method: 'POST', data: {} });
    } catch (e) {
      // Se reintenta la próxima vez que la app sincronice; Google da 3 días antes de devolver el pago
      logger.error('No se pudo confirmar (acknowledge) la compra en Google Play', { uid, productId, error: e?.response?.data || String(e) });
    }
  }
  return { premiumUntil: until.toISOString() };
});

// Pago por transferencia directa (Bre-B): la persona sube el comprobante (fl_manual_payments) y el
// administrador lo aprueba o rechaza desde Planes. Al aprobar se suman los meses de Premium.
exports.revisarPagoManual = onCall({ region: 'us-central1' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión.');
  const reviewer = await db.collection('users').doc(req.auth.uid).get();
  if (!reviewer.exists || reviewer.data().role !== 'admin') throw new HttpsError('permission-denied', 'Solo el administrador revisa pagos.');
  const id = String(req.data?.id || '');
  const approve = req.data?.approve === true;
  const note = String(req.data?.note || '').slice(0, 200);
  if (!id) throw new HttpsError('invalid-argument', 'Falta el comprobante.');

  const ref = db.collection('fl_manual_payments').doc(id);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'No existe ese comprobante.');
    const p = snap.data();
    if (p.status !== 'PENDING') return { status: p.status };
    const reviewed = { reviewedAt: admin.firestore.FieldValue.serverTimestamp(), reviewedBy: req.auth.uid, reviewNote: note };
    if (!approve) { t.update(ref, { status: 'REJECTED', ...reviewed }); return { status: 'REJECTED' }; }

    const plan = PLANS[p.plan];
    if (!plan) throw new HttpsError('invalid-argument', 'Plan no válido.');
    const userRef = db.collection('users').doc(p.userId);
    const user = await t.get(userRef);
    const now = new Date();
    const current = user.exists && user.data().premiumUntil ? user.data().premiumUntil.toDate() : null;
    const until = new Date(current && current > now ? current : now);
    until.setMonth(until.getMonth() + plan.months);
    t.set(userRef, { premiumUntil: admin.firestore.Timestamp.fromDate(until), plan: p.plan }, { merge: true });
    t.update(ref, { status: 'APPROVED', premiumUntil: admin.firestore.Timestamp.fromDate(until), ...reviewed });
    return { status: 'APPROVED', premiumUntil: until.toISOString() };
  });
});


// Gestión de usuarios (Configuración, solo administrador): las cuentas de inicio de sesión de
// Firebase con su nombre, foto y si son invitados de verdad (anónimos, sin Google). La lista de la
// app se armaba solo con los perfiles de Firestore (users/{uid}), que pueden faltar o tener el nombre
// "Invitado" aunque la persona ya haya entrado con Google; con esto se cruzan las dos fuentes.
// Amigos: buscar a una persona por su correo COMPLETO y exacto (lib/friends.ts searchPeople).
// Los correos no son públicos: solo responde si la persona deja que la encuentren, y solo con su perfil
// público (nombre, foto, @usuario), nunca el correo ni nada más. Escribir parte del correo no encuentra a nadie.
exports.buscarPorCorreo = onCall({ region: 'us-central1' }, async (req) => {
  if (!req.auth || req.auth.token.firebase?.sign_in_provider === 'anonymous') throw new HttpsError('unauthenticated', 'Inicia sesión.');
  const email = String(req.data?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return { found: false };
  let uid;
  try { uid = (await admin.auth().getUserByEmail(email)).uid; } catch { return { found: false }; }
  if (uid === req.auth.uid) return { found: false };
  const p = await db.collection('fl_profiles').doc(uid).get();
  if (!p.exists || p.get('searchable') === false) return { found: false };
  return { found: true, profile: { uid, name: p.get('name') || '', photo: p.get('photo') || null, username: p.get('username') || '' } };
});

exports.listarUsuarios = onCall({ region: 'us-central1', timeoutSeconds: 120 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión.');
  const me = await db.collection('users').doc(req.auth.uid).get();
  if (!me.exists || me.data().role !== 'admin') throw new HttpsError('permission-denied', 'Solo el administrador ve los usuarios.');
  const out = [];
  let token;
  do {
    const page = await admin.auth().listUsers(1000, token);
    for (const u of page.users) {
      const google = u.providerData.find(p => p.providerId === 'google.com');
      const named = google || u.providerData.find(p => p.displayName || p.email) || {};
      out.push({
        uid: u.uid,
        name: u.displayName || named.displayName || '',
        email: u.email || named.email || '',
        photoURL: u.photoURL || named.photoURL || '',
        providers: u.providerData.map(p => p.providerId),
        // Invitado = entró con "Probar sin cuenta" y nunca vinculó Google (sin proveedores ni correo)
        anonymous: u.providerData.length === 0 && !u.email,
        createdAt: u.metadata.creationTime || null,
        lastSignIn: u.metadata.lastSignInTime || u.metadata.lastRefreshTime || null,
      });
    }
    token = page.pageToken;
  } while (token);
  return { users: out };
});

// Aviso al administrador (notificación push) cada vez que alguien envía un comprobante
exports.avisarComprobante = onDocumentCreated({ document: 'fl_manual_payments/{id}', region: 'us-central1' }, async (event) => {
  const p = event.data?.data();
  if (!p || p.status !== 'PENDING') return;
  const admins = await db.collection('users').where('role', '==', 'admin').get();
  const amount = Number(p.amount || 0).toLocaleString('es-CO');
  for (const a of admins.docs) {
    const tokens = (a.get('pushTokens') || []).filter(Boolean);
    if (!tokens.length) continue;
    const res = await admin.messaging().sendEachForMulticast({
      tokens,
      data: {
        title: '🧾 Nuevo comprobante por revisar',
        body: `${p.userName || p.userEmail || 'Alguien'} envió $${amount} (plan ${p.plan}). Toca para revisarlo.`,
        url: '/planes',
        tag: `comprobante-${event.params.id}`,
      },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    const dead = tokens.filter((_, i) => {
      const code = res.responses[i].error?.code || '';
      return code.includes('registration-token-not-registered') || code.includes('invalid-registration-token');
    });
    if (dead.length) await a.ref.update({ pushTokens: admin.firestore.FieldValue.arrayRemove(...dead) });
  }
});

// ── Amigos: aviso al celular ─────────────────────────────────────────
// Envía una notificación push a una persona (a todos sus celulares con FLOWI) y limpia los que ya no sirven.
// `make` puede ser el mensaje o una función que lo arma en el idioma de la persona (users/{uid}.lang).
async function pushTo(uid, make) {
  const ref = db.collection('users').doc(uid);
  const user = await ref.get();
  const tokens = ((user.exists && user.get('pushTokens')) || []).filter(Boolean);
  if (!tokens.length) return;
  const lang = normalizeLang(user.exists && user.get('lang'));
  const data = typeof make === 'function' ? make(lang) : make;
  const res = await admin.messaging().sendEachForMulticast({ tokens, data, webpush: { headers: { Urgency: 'high', TTL: '86400' } } });
  const dead = tokens.filter((_, i) => {
    const code = res.responses[i].error?.code || '';
    return code.includes('registration-token-not-registered') || code.includes('invalid-registration-token');
  });
  if (dead.length) await ref.update({ pushTokens: admin.firestore.FieldValue.arrayRemove(...dead) });
}
const { t: msg, locale: msgLocale, normalizeLang } = require('./messages');
const firstName = (n, lang = 'es') => String(n || msg(lang, 'Alguien')).trim().split(/\s+/)[0];

// Alguien te envió una solicitud de amistad
exports.avisarSolicitudAmistad = onDocumentCreated({ document: 'fl_friend_requests/{id}', region: 'us-central1' }, async (event) => {
  const r = event.data?.data();
  if (!r || r.status !== 'pending' || !r.to) return;
  await pushTo(r.to, (lang) => ({
    title: msg(lang, '👋 {a} quiere ser tu amigo', { a: firstName(r.fromName, lang) }),
    body: msg(lang, 'Acepta la solicitud en FLOWI para compartir gastos.'),
    url: '/amigos',
    tag: `amistad-${event.params.id}`,
  }));
});

// Te invitaron a un hogar (lib/households.ts)
exports.avisarInvitacionHogar = onDocumentCreated({ document: 'fl_household_invites/{id}', region: 'us-central1' }, async (event) => {
  const r = event.data?.data();
  if (!r || r.status !== 'pending' || !r.to) return;
  await pushTo(r.to, (lang) => ({
    title: msg(lang, '🏠 {a} te invitó a su hogar', { a: firstName(r.fromName, lang) }),
    body: msg(lang, '«{a}»: compartan los gastos de la casa en FLOWI.', { a: String(r.householdName || '').slice(0, 40) }),
    url: '/servicios/hogar',
    tag: `hogar-${event.params.id}`,
  }));
});

// Aceptaron tu solicitud
exports.avisarAmistadAceptada = onDocumentUpdated({ document: 'fl_friend_requests/{id}', region: 'us-central1' }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status === 'accepted' || after.status !== 'accepted') return;
  await pushTo(after.from, (lang) => ({
    title: msg(lang, '🤝 {a} aceptó tu solicitud', { a: firstName(after.toName, lang) }),
    body: msg(lang, 'Ya son amigos en FLOWI.'),
    url: '/amigos',
    tag: `amistad-ok-${event.params.id}`,
  }));
});

// Un amigo te compartió un gasto (lib/sharedLinks.ts)
exports.avisarGastoCompartido = onDocumentCreated({ document: 'fl_shared_links/{id}', region: 'us-central1' }, async (event) => {
  const l = event.data?.data();
  if (!l || l.status !== 'pending' || !l.friend) return;
  // Gasto del hogar (lib/households.ts): le entra solo, no tiene que aceptarlo
  if (l.household) {
    await pushTo(l.friend, (lang) => ({
      title: msg(lang, '🏠 {a} anotó un gasto del hogar', { a: firstName(l.ownerName, lang) }),
      body: msg(lang, '{a}: te toca ${b}.', {
        a: String(l.description || msg(lang, 'Un gasto')).slice(0, 60),
        b: Math.round(Number(l.share || 0)).toLocaleString(msgLocale(lang)),
      }),
      url: '/servicios/hogar',
      tag: `hogar-gasto-${event.params.id}`,
    }));
    return;
  }
  await pushTo(l.friend, (lang) => ({
    title: msg(lang, '👥 {a} compartió un gasto contigo', { a: firstName(l.ownerName, lang) }),
    body: msg(lang, '{a}: te toca ${b}. Acéptalo en FLOWI.', {
      a: String(l.description || msg(lang, 'Un gasto')).slice(0, 60),
      b: Math.round(Number(l.share || 0)).toLocaleString(msgLocale(lang)),
    }),
    url: '/servicios/compartidos',
    tag: `compartido-${event.params.id}`,
  }));
});

// Un amigo te envió un gasto que es tuyo (p. ej. te escaneó el recibo): aviso para aceptarlo
exports.avisarGastoEnviado = onDocumentCreated({ document: 'fl_sent_expenses/{id}', region: 'us-central1' }, async (event) => {
  const g = event.data?.data();
  if (!g || g.status !== 'pending' || !g.to) return;
  await pushTo(g.to, (lang) => ({
    title: msg(lang, '🧾 {a} te envió un gasto', { a: firstName(g.fromName, lang) }),
    body: msg(lang, '{a}: ${b}. Acéptalo en FLOWI.', {
      a: String(g.description || g.merchant || msg(lang, 'Un gasto')).slice(0, 60),
      b: Math.round(Number(g.amount || 0)).toLocaleString(msgLocale(lang)),
    }),
    url: '/servicios/compartidos',
    tag: `enviado-${event.params.id}`,
  }));
});

// Tu amigo aceptó el gasto que le compartiste, o te registró un abono
// Fiados de Mi negocio con clientes que usan FLOWI (fl_biz_debts, lib/bizLinks.ts):
//  - nuevo fiado → aviso al cliente
//  - el cliente lo acepta o propone un abono → aviso al negocio
//  - el negocio aprueba o rechaza un abono → aviso al cliente
const money = (n, lang) => Math.round(Number(n || 0)).toLocaleString(msgLocale(lang));
exports.avisarFiadoNegocio = onDocumentCreated({ document: 'fl_biz_debts/{id}', region: 'us-central1' }, async (event) => {
  const l = event.data?.data();
  if (!l || !l.customer) return;
  await pushTo(l.customer, (lang) => ({
    title: msg(lang, '🏪 {a} anotó un fiado a tu nombre', { a: String(l.bizName || '').slice(0, 40) }),
    body: msg(lang, 'Debes ${a}. Revísalo en Deudas de FLOWI.', { a: money(Number(l.total || 0) - Number(l.paid || 0), lang) }),
    url: '/deudas',
    tag: `fiado-${event.params.id}`,
  }));
});

exports.avisarCambioFiado = onDocumentUpdated({ document: 'fl_biz_debts/{id}', region: 'us-central1' }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const id = event.params.id;
  if (before.status === 'pending' && after.status === 'accepted') {
    await pushTo(after.owner, (lang) => ({
      title: msg(lang, '🤝 {a} aceptó su fiado', { a: firstName(after.customerName, lang) }),
      body: msg(lang, 'Ya lo ve en su FLOWI y puede registrar abonos.'),
      url: '/servicios/negocio', tag: `fiado-ok-${id}`,
    }));
  }
  const prev = new Map((before.proposals || []).map((p) => [p.id, p.state]));
  for (const p of after.proposals || []) {
    const was = prev.get(p.id);
    if (!was && p.state === 'pending') {
      await pushTo(after.owner, (lang) => ({
        title: msg(lang, '💸 {a} dice que te abonó ${b}', { a: firstName(after.customerName, lang), b: money(p.amount, lang) }),
        body: msg(lang, 'Apruébalo en Mi negocio para que cuente.'),
        url: '/servicios/negocio', tag: `fiado-abono-${id}-${p.id}`,
      }));
    } else if (was === 'pending' && (p.state === 'approved' || p.state === 'rejected')) {
      await pushTo(after.customer, (lang) => ({
        title: p.state === 'approved'
          ? msg(lang, '✅ {a} aprobó tu abono de ${b}', { a: String(after.bizName || '').slice(0, 40), b: money(p.amount, lang) })
          : msg(lang, '❌ {a} no aprobó tu abono de ${b}', { a: String(after.bizName || '').slice(0, 40), b: money(p.amount, lang) }),
        body: p.state === 'approved'
          ? msg(lang, 'Te quedan ${a} por pagar.', { a: money(Number(after.total || 0) - Number(after.paid || 0), lang) })
          : msg(lang, 'Escríbele si ya le pagaste.'),
        url: '/deudas', tag: `fiado-resp-${id}-${p.id}`,
      }));
    }
  }
});

exports.avisarCambioCompartido = onDocumentUpdated({ document: 'fl_shared_links/{id}', region: 'us-central1' }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  if (before.status === 'pending' && after.status === 'accepted') {
    if (after.household) return; // los del hogar se aceptan solos: no hace falta avisar
    await pushTo(after.owner, (lang) => ({
      title: msg(lang, '🤝 {a} aceptó el gasto compartido', { a: firstName(after.friendName, lang) }),
      body: msg(lang, '{a} ya está en su FLOWI.', { a: String(after.description || '').slice(0, 60) }),
      url: '/servicios/compartidos',
      tag: `compartido-ok-${event.params.id}`,
    }));
    return;
  }
  // Quien pagó borró el gasto: avisarle al amigo que ya lo había aceptado (si no lo aceptó, solo le desaparece)
  if (before.status === 'accepted' && after.status === 'deleted') {
    await pushTo(after.friend, (lang) => ({
      title: msg(lang, '🗑️ {a} borró un gasto compartido', { a: firstName(after.ownerName, lang) }),
      body: msg(lang, '{a}: decide si lo borras de tus gastos o lo dejas.', { a: String(after.description || msg(lang, 'un gasto compartido')).slice(0, 60) }),
      url: '/servicios/compartidos',
      tag: `compartido-borrado-${event.params.id}`,
    }));
    return;
  }
  // Abono nuevo anotado por el amigo: avisarle a quien pagó
  const prev = new Set((before.payments || []).map((p) => p.id));
  const added = (after.payments || []).filter((p) => !prev.has(p.id) && p.by === after.friend);
  if (added.length) {
    const total = added.reduce((s, p) => s + Number(p.amount || 0), 0);
    await pushTo(after.owner, (lang) => ({
      title: msg(lang, '💸 {a} dice que te abonó ${b}', { a: firstName(after.friendName, lang), b: Math.round(total).toLocaleString(msgLocale(lang)) }),
      body: msg(lang, 'De {a}. Confirma a qué cuenta te llegó.', { a: String(after.description || msg(lang, 'un gasto compartido')).slice(0, 60) }),
      url: '/servicios/compartidos',
      tag: `abono-${event.params.id}-${added[0].id}`,
    }));
  }
});

// Chat con un negocio (lib/bizChat.ts): mensaje nuevo → aviso al celular del otro lado.
exports.avisarMensajeNegocio = onDocumentCreated({ document: 'fl_biz_chats/{chatId}/messages/{msgId}', region: 'us-central1' }, async (event) => {
  const m = event.data?.data();
  if (!m || !m.from) return;
  const chat = await db.collection('fl_biz_chats').doc(event.params.chatId).get().catch(() => null);
  if (!chat || !chat.exists) return;
  const c = chat.data();
  const to = m.from === c.owner ? c.customer : c.owner;
  if (!to) return;
  const toOwner = to === c.owner;
  const text = String(m.text || '').slice(0, 120);
  await pushTo(to, (lang) => ({
    title: toOwner
      ? msg(lang, '💬 {a} le escribió a {b}', { a: firstName(c.customerName, lang), b: String(c.bizName || '').slice(0, 40) })
      : msg(lang, '🏪 {a} te escribió', { a: String(c.bizName || '').slice(0, 40) }),
    body: text || msg(lang, '📷 Foto'),
    url: `/amigos/chat?b=${encodeURIComponent(event.params.chatId)}`,
    tag: `bizchat-${event.params.chatId}`,
  }));
});

// Chat entre amigos (lib/chat.ts): mensaje nuevo → aviso al celular de la otra persona, también con la app cerrada.
// Si tiene FLOWI abierto en pantalla, el celular no lo muestra (worker/index.js): ahí sale el aviso dentro de la app.
exports.avisarMensajeChat = onDocumentCreated({ document: 'fl_chats/{chatId}/messages/{msgId}', region: 'us-central1' }, async (event) => {
  const m = event.data?.data();
  const { chatId } = event.params;
  if (!m || !m.from || typeof m.text !== 'string' || m.kind === 'ttl' || (!m.text && !m.image)) return; // el cambio de duración no avisa
  const users = String(chatId).split('_');
  const to = users.find(u => u !== m.from);
  if (!to || users.length !== 2) return;
  const [sender, receiver, chat, senderUser] = await Promise.all([
    db.collection('fl_profiles').doc(m.from).get().catch(() => null),
    db.collection('users').doc(to).get().catch(() => null),
    db.collection('fl_chats').doc(chatId).get().catch(() => null),
    db.collection('users').doc(m.from).get().catch(() => null),
  ]);
  // Chat de soporte escrito por un administrador: el aviso dice "Soporte FLOWI"
  const fromSupport = chat?.exists && chat.get('support') === true && senderUser?.exists && senderUser.get('role') === 'admin';
  const name = fromSupport ? 'Soporte FLOWI' : sender?.exists ? sender.get('name') : '';
  // Chat bloqueado por quien recibe: la notificación no muestra el texto
  const locked = ((receiver?.exists && receiver.get('lockedChats')) || []).includes(chatId);
  await pushTo(to, (lang) => ({
    title: msg(lang, '💬 {a} te escribió', { a: fromSupport ? name : firstName(name, lang) }),
    body: locked ? msg(lang, '🔒 Mensaje en un chat bloqueado') : (m.text ? m.text.slice(0, 140) : msg(lang, '📷 Foto')),
    url: `/amigos/chat?u=${m.from}`,
    tag: `chat-${chatId}`, // los mensajes seguidos de la misma persona se juntan en un solo aviso
  }));
});

// Reporte de un usuario desde el chat (lib/chatSafety.ts): aviso a los administradores para revisarlo
exports.avisarReporte = onDocumentCreated({ document: 'fl_reports/{id}', region: 'us-central1' }, async (event) => {
  const r = event.data?.data();
  if (!r) return;
  const reasons = { acoso: 'acoso', estafa: 'estafa', spam: 'spam', inapropiado: 'contenido inapropiado', otro: 'otro motivo' };
  const admins = await db.collection('users').where('role', '==', 'admin').get();
  for (const a of admins.docs) {
    await pushTo(a.id, {
      title: `🚩 Reporte en el chat: ${reasons[r.reason] || 'otro motivo'}`,
      body: `${firstName(r.reporterName)} reportó a ${String(r.reportedName || 'alguien').slice(0, 40)}. Toca para revisarlo.`,
      url: '/servicios/opiniones',
      tag: `reporte-${event.params.id}`,
    });
  }
});

// Comentario o sugerencia nueva (app/servicios/opiniones): aviso a los administradores
exports.avisarComentario = onDocumentCreated({ document: 'fl_feedback/{id}', region: 'us-central1' }, async (event) => {
  const f = event.data?.data();
  if (!f) return;
  const emoji = { gusta: '👍', mejorar: '👎', idea: '💡', error: '🐞' }[f.type] || '💬';
  const admins = await db.collection('users').where('role', '==', 'admin').get();
  for (const a of admins.docs) {
    if (a.id === f.userId) continue; // si lo escribió el mismo administrador, no se avisa
    await pushTo(a.id, {
      title: `${emoji} Comentario nuevo · ${String(f.area || '').slice(0, 30)}`,
      body: `${firstName(f.userName)}: ${String(f.text || '').slice(0, 120)}`,
      url: '/servicios/opiniones',
      tag: `comentario-${event.params.id}`,
    });
  }
});

// ── Eliminar mi cuenta ────────────────────────────────────────────────
// La persona borra su cuenta y todo lo que registró (Ley 1581: derecho a suprimir sus datos).
// Se conserva solo el registro de los pagos (valor, plan, fecha y estado), como dice la política;
// a los comprobantes de transferencia se les quita la imagen y los datos personales.
const USER_COLLECTIONS = ['fl_expenses', 'fl_debts', 'fl_customCategories', 'fl_notes', 'fl_reminders',
  'fl_goals', 'fl_investments', 'fl_accounts', 'fl_transfers', 'fl_receipt_photos'];

async function deleteWhere(collection, uid) {
  let total = 0;
  for (;;) {
    const snap = await db.collection(collection).where('userId', '==', uid).limit(400).get();
    if (snap.empty) return total;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
  }
}

exports.eliminarMiCuenta = onCall({ region: 'us-central1', timeoutSeconds: 300 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión.');
  if (req.data?.confirm !== 'ELIMINAR') throw new HttpsError('invalid-argument', 'Falta la confirmación.');
  const uid = req.auth.uid;
  const userRef = db.collection('users').doc(uid);
  const user = await userRef.get();
  if (user.exists && user.data().role === 'admin') {
    throw new HttpsError('permission-denied', 'La cuenta de administrador no se puede eliminar desde la app.');
  }

  let removed = 0;
  for (const c of USER_COLLECTIONS) removed += await deleteWhere(c, uid);

  const manual = await db.collection('fl_manual_payments').where('userId', '==', uid).get();
  if (!manual.empty) {
    const batch = db.batch();
    manual.docs.forEach((d) => batch.update(d.ref, {
      image: admin.firestore.FieldValue.delete(), userName: admin.firestore.FieldValue.delete(),
      userEmail: admin.firestore.FieldValue.delete(), note: admin.firestore.FieldValue.delete(), accountDeleted: true,
    }));
    await batch.commit();
  }

  // Comentarios y sugerencias que envió
  for (;;) {
    const fb = await db.collection('fl_feedback').where('userId', '==', uid).limit(400).get();
    if (fb.empty) break;
    const batch = db.batch();
    fb.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += fb.size;
  }
  // Amigos: perfil público, buscador y solicitudes donde está la persona
  // Gastos compartidos con amigos donde participa
  for (;;) {
    const links = await db.collection('fl_shared_links').where('users', 'array-contains', uid).limit(400).get();
    if (links.empty) break;
    const batch = db.batch();
    links.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += links.size;
  }
  // Chats con amigos (las conversaciones y todos sus mensajes) y los contactos que bloqueó
  for (;;) {
    const chats = await db.collection('fl_chats').where('users', 'array-contains', uid).limit(50).get();
    if (chats.empty) break;
    for (const c of chats.docs) {
      await db.recursiveDelete(c.ref);
      removed += 1;
    }
  }
  for (;;) {
    const blocks = await db.collection('fl_blocks').where('blocker', '==', uid).limit(400).get();
    if (blocks.empty) break;
    const batch = db.batch();
    blocks.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += blocks.size;
  }
  // Su lugar en el ranking de cada mes
  const ranks = await db.collection('fl_rank').where('uid', '==', uid).get();
  for (const d of ranks.docs) { await d.ref.delete(); removed += 1; }
  await db.collection('fl_profiles').doc(uid).delete().catch(() => {});
  await db.collection('fl_directory').doc(uid).delete().catch(() => {});
  for (;;) {
    const reqs = await db.collection('fl_friend_requests').where('users', 'array-contains', uid).limit(400).get();
    if (reqs.empty) break;
    const batch = db.batch();
    reqs.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += reqs.size;
  }

  // Hogar: sale de los hogares (si queda vacío, se borra) y se borran sus invitaciones
  const homes = await db.collection('fl_households').where('members', 'array-contains', uid).get();
  for (const h of homes.docs) {
    const members = (h.get('members') || []).filter((m) => m !== uid);
    if (!members.length) await h.ref.delete();
    else await h.ref.update({ members, split: null, ...(h.get('owner') === uid ? { owner: members[0] } : {}) });
    removed += 1;
  }
  for (;;) {
    const inv = await db.collection('fl_household_invites').where('users', 'array-contains', uid).limit(400).get();
    if (inv.empty) break;
    const batch = db.batch();
    inv.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += inv.size;
  }

  await userRef.delete();
  await admin.auth().deleteUser(uid).catch((e) => logger.warn('No se pudo borrar el usuario de Auth', e.code));
  logger.info('Cuenta eliminada', { removed });
  return { ok: true, removed };
});

// ── Recordatorios push ────────────────────────────────────────────────
// Cada 5 minutos revisa qué recordatorios tocan y los envía al celular (lógica en reminders.mjs).
// Antes lo hacía GitHub Actions, que atrasaba la tarea varias horas y se perdían avisos.
exports.enviarRecordatorios = onSchedule({
  schedule: 'every 5 minutes', timeZone: 'America/Bogota', region: 'us-central1',
  timeoutSeconds: 120, retryCount: 0, maxInstances: 1,
}, async () => {
  const { runReminders } = await import('./reminders.mjs');
  await runReminders();
});

// ── Notificación de prueba ────────────────────────────────────────────
// Desde Configuración: envía un aviso real a ESTE celular (el token que manda la app, que debe
// estar registrado en el perfil) y dice si Google lo aceptó. Sirve para saber si el problema
// está en el servidor o en los permisos del celular.
exports.probarNotificacion = onCall({ region: 'us-central1' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión.');
  const userRef = db.collection('users').doc(req.auth.uid);
  const user = await userRef.get();
  const tokens = (user.exists && user.data().pushTokens) || [];
  const token = String(req.data?.token || '');
  if (!token) throw new HttpsError('invalid-argument', 'Falta el identificador de este celular.');
  if (!tokens.includes(token)) return { ok: false, reason: 'not-registered', registered: tokens.length };
  try {
    await admin.messaging().send({
      token,
      data: { title: 'Prueba de FLOWI ✓', body: 'Si ves esto, las notificaciones con la app cerrada funcionan.', url: '/configuracion', tag: `test-${Date.now()}` },
      webpush: { headers: { Urgency: 'high', TTL: '600' } },
    });
    return { ok: true, registered: tokens.length };
  } catch (e) {
    const code = e.code || 'error';
    if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(code)) {
      await userRef.update({ pushTokens: admin.firestore.FieldValue.arrayRemove(token) });
    }
    return { ok: false, reason: code, registered: tokens.length };
  }
});

// ── Mudanza a la nueva dirección (lib/move.ts) ──────────────────────────────────────────────
// La app vieja pide un código de un solo uso (válido 10 min) con la sesión de quien lo pide y sus
// ajustes; la app nueva lo canjea por un "token" de esa MISMA cuenta (sirve también para invitados).
// En la base solo se guarda la huella (sha256) del código, nunca el código.
exports.crearMudanza = onCall({ region: 'us-central1' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Inicia sesión para mudarte.');
  const prefs = req.data?.prefs && typeof req.data.prefs === 'object' ? req.data.prefs : {};
  if (JSON.stringify(prefs).length > 70000) throw new HttpsError('invalid-argument', 'Demasiados ajustes.');
  const code = crypto.randomBytes(24).toString('base64url');
  await db.collection('fl_moves').doc(sha256(code)).set({
    uid: req.auth.uid,
    prefs,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
  });
  return { code };
});

exports.usarMudanza = onCall({ region: 'us-central1' }, async (req) => {
  const code = String(req.data?.code || '');
  if (code.length < 20 || code.length > 80) throw new HttpsError('invalid-argument', 'Código no válido.');
  const ref = db.collection('fl_moves').doc(sha256(code));
  const move = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    tx.delete(ref); // un solo uso
    return snap.data();
  });
  if (!move) throw new HttpsError('not-found', 'Este enlace ya se usó o no existe. Vuelve a tocar Mudarme.');
  if (move.expiresAt.toMillis() < Date.now()) throw new HttpsError('deadline-exceeded', 'El enlace venció. Vuelve a tocar Mudarme.');
  const token = await admin.auth().createCustomToken(move.uid);
  logger.info('Mudanza', { uid: move.uid });
  return { token, prefs: move.prefs || {} };
});

// Ranking del mes (días con registros) y premio de una semana de Premium a los 3 primeros (ranking.js)
const ranking = require('./ranking').setup({ admin, db, onDocumentCreated, onSchedule, logger, pushTo, msg });
exports.contarDiaRanking = ranking.contarDiaRanking;
exports.premiarRanking = ranking.premiarRanking;
