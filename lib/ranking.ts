// Ranking del mes: lectura desde Firestore (fl_rank) y la decisión de aparecer o no.
// El conteo lo hace el servidor (functions/ranking.js) cada vez que se registra algo en un día nuevo.
import { collection, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { getLocalDateString } from './dateUtils';
import { updateUserProfile } from './firestore';
import { RankEntry, sortRank } from './rankingCore';

export const currentMonth = () => getLocalDateString().slice(0, 7);

/** Quienes aceptaron aparecer, ya ordenados. */
export async function loadRanking(month = currentMonth()): Promise<RankEntry[]> {
  const snap = await getDocs(query(collection(db, 'fl_rank'), where('month', '==', month), where('visible', '==', true)));
  return sortRank(snap.docs.map(d => d.data() as RankEntry).filter(e => (e.count || 0) > 0));
}

/** Mi propio conteo del mes (aunque no aparezca en el ranking). */
export async function loadMyRank(uid: string, month = currentMonth()): Promise<RankEntry | null> {
  const s = await getDoc(doc(db, 'fl_rank', `${month}_${uid}`)).catch(() => null);
  return s?.exists() ? (s.data() as RankEntry) : null;
}

/** Aparecer o no en el ranking (se guarda en el perfil y en el conteo de este mes, si ya existe). */
export async function setRankingVisible(uid: string, visible: boolean, month = currentMonth()) {
  await updateUserProfile(uid, { rankingVisible: visible });
  await updateDoc(doc(db, 'fl_rank', `${month}_${uid}`), { visible }).catch(() => { /* aún no tiene días este mes */ });
}
