// Ranking del mes (botón de trofeo en la app): cuenta los DÍAS en que cada persona registró algo
// (no la cantidad de registros, para que no se gane metiendo 200 gastos en un día).
//
// fl_rank/{AAAA-MM}_{uid}: { uid, month, days: ['AAAA-MM-DD'…], count, visible, name, photo, username,
//                            lastDayAt }   — lo escribe solo el servidor (la persona solo cambia visible).
// visible = la persona aceptó aparecer en el ranking (users/{uid}.rankingVisible === true). Los demás
// solo pueden leer los documentos visibles (firestore.rules).
//
// El 1 de cada mes los 3 primeros del mes anterior reciben una semana de Premium
// (users/{uid}.premiumUntil + rankAward, que la app usa para mostrar la animación del premio).

const TZ = 'America/Bogota';
const PRIZE_PLACES = 3;
const PRIZE_DAYS = 7;

/** Día (AAAA-MM-DD) en Colombia. */
function bogotaDay(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Mes anterior a AAAA-MM. */
function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Ordena el ranking: más días primero; si empatan, gana quien llegó primero a ese número. */
function sortRank(list) {
  const t = (x) => (x.lastDayAt && x.lastDayAt.toMillis ? x.lastDayAt.toMillis() : Number.MAX_SAFE_INTEGER);
  return [...list].sort((a, b) => (b.count || 0) - (a.count || 0) || t(a) - t(b));
}

function setup({ admin, db, onDocumentCreated, onSchedule, logger, pushTo, msg }) {
  const FieldValue = admin.firestore.FieldValue;

  /** Suma el día de este registro al ranking del mes (una sola vez por día). */
  async function countDay(uid, when) {
    const day = bogotaDay(when);
    const month = day.slice(0, 7);
    const ref = db.collection('fl_rank').doc(`${month}_${uid}`);
    const snap = await ref.get();
    if (snap.exists && (snap.get('days') || []).includes(day)) return;
    const [user, prof] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('fl_profiles').doc(uid).get(),
    ]);
    if (!user.exists) return;
    const days = Array.from(new Set([...(snap.exists ? snap.get('days') || [] : []), day])).sort();
    await ref.set({
      uid, month, days, count: days.length,
      visible: user.get('rankingVisible') === true,
      name: (prof.exists && prof.get('name')) || user.get('name') || '',
      photo: (prof.exists && prof.get('photo')) || null,
      username: (prof.exists && prof.get('username')) || '',
      lastDayAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  const contarDiaRanking = onDocumentCreated({ document: 'fl_expenses/{id}', region: 'us-central1' }, async (event) => {
    const t = event.data?.data();
    if (!t || !t.userId || t.deleted) return;
    // Cuenta el día en que se REGISTRA, no la fecha que se le pone al gasto: antes se podía, el día 30,
    // anotar gastos con fechas del 1 al 29 y llenar el mes de días (trampa). Anotar hoy el gasto de ayer
    // cuenta hoy, que es el hábito que se premia.
    await countDay(t.userId, event.time ? new Date(event.time) : new Date());
  });

  // 1 de cada mes, 12:10 a. m.: premio a los 3 primeros del mes anterior
  const premiarRanking = onSchedule({ schedule: '10 0 1 * *', timeZone: TZ, region: 'us-central1', retryCount: 2 }, async () => {
    const month = prevMonth(bogotaDay(new Date()).slice(0, 7));
    const awardRef = db.collection('fl_rank_awards').doc(month);
    if ((await awardRef.get()).exists) return; // ya se entregó
    const snap = await db.collection('fl_rank').where('month', '==', month).where('visible', '==', true).get();
    const candidates = [];
    for (const d of sortRank(snap.docs.map((x) => x.data()))) {
      if (candidates.length >= PRIZE_PLACES) break;
      if (!d.count) continue;
      const u = await db.collection('users').doc(d.uid).get();
      if (!u.exists || u.get('role') === 'admin') continue; // el administrador no compite por el premio
      candidates.push(d);
    }
    const winners = [];
    for (const [i, d] of candidates.entries()) {
      const place = i + 1;
      const userRef = db.collection('users').doc(d.uid);
      let until;
      await db.runTransaction(async (t) => {
        const u = await t.get(userRef);
        const cur = u.get('premiumUntil') && u.get('premiumUntil').toDate ? u.get('premiumUntil').toDate() : null;
        const from = cur && cur > new Date() ? cur : new Date();
        until = new Date(from.getTime() + PRIZE_DAYS * 86400000);
        t.set(userRef, {
          premiumUntil: admin.firestore.Timestamp.fromDate(until),
          rankAward: { month, place, days: d.count, until: admin.firestore.Timestamp.fromDate(until), seen: false },
        }, { merge: true });
      });
      winners.push({ uid: d.uid, place, days: d.count, name: d.name || '', photo: d.photo || null, username: d.username || '' });
      await pushTo(d.uid, (lang) => ({
        title: msg(lang, '🏆 ¡Quedaste #{a} en el ranking del mes!', { a: place }),
        body: msg(lang, 'Por tu uso constante ganaste una semana de Premium.'),
        url: '/ranking',
        tag: `ranking-${month}`,
      })).catch(() => {});
    }
    await awardRef.set({ month, winners, createdAt: FieldValue.serverTimestamp() });
    logger.info('Premios del ranking', { month, winners: winners.length });
  });

  return { contarDiaRanking, premiarRanking };
}

module.exports = { setup, bogotaDay, prevMonth, sortRank };
