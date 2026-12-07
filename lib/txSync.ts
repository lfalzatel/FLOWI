'use client';
// Gastos e ingresos con "solo lo nuevo": para cuidar las lecturas de Firebase (la capa gratis).
//
// Antes, cada vez que se abría la app (pasada media hora), Firebase volvía a enviar y COBRAR todos los
// movimientos de la persona, aunque el celular ya los tuviera guardados. Ahora:
//  1) Se muestran al instante los que están guardados en el celular (no cuesta nada).
//  2) Se escuchan solo los movimientos cambiados después de la última vez (campo updatedAt, hora del
//     servidor; borrar = deleted: true). Normalmente son 0 a 10 lecturas por apertura.
//  3) Una vez por semana (o si la persona borró todo desde otro celular, o si el celular no tiene nada
//     guardado) se leen todos de nuevo, para corregir cualquier diferencia: por ejemplo cambios hechos con
//     una versión vieja de la app, que no marcaba updatedAt.
//  4) Los cambios hechos en este celular se ven al instante por un evento (lib/firestore.ts → emitTx).
//  5) Se anota cuántos movimientos hay. Si al abrir el celular tiene menos guardados (Android liberó espacio
//     y borró parte de la memoria), se leen todos de nuevo: antes se veían meses incompletos o vacíos
//     (septiembre y octubre) hasta la lectura semanal, aunque en Firebase estaban todos.
import {
  collection, doc, getDocsFromCache, getDocsFromServer, onSnapshot, query, Timestamp, where,
  type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { deleteDoc } from '@/lib/db';
import { TX_LOCAL_EVENT, type Transaction, type TxLocalChange } from '@/lib/firestore';

const FULL_EVERY_MS = 7 * 24 * 3600 * 1000; // lectura completa semanal
const MARGIN_MS = 10 * 60 * 1000;           // se vuelve a pedir un poco antes de la última hora vista
const PURGE_AFTER_MS = 30 * 24 * 3600 * 1000; // los borrados se eliminan de verdad tras 30 días

interface SyncState { last: number; full: number; count?: number }
const stateKey = (uid: string) => `flowi_txsync_${uid}`;
function readState(uid: string): SyncState | null {
  try {
    const s = JSON.parse(localStorage.getItem(stateKey(uid)) || 'null');
    return s && typeof s.last === 'number' && typeof s.full === 'number' ? s : null;
  } catch { return null; }
}
function saveState(uid: string, s: SyncState) {
  try { localStorage.setItem(stateKey(uid), JSON.stringify(s)); } catch { /* sin almacenamiento */ }
}

const millis = (v: any): number => (v instanceof Timestamp ? v.toMillis() : 0);

function toTx(id: string, data: DocumentData): Transaction {
  return { id, ...data, date: data.date instanceof Timestamp ? data.date.toDate() : data.date instanceof Date ? data.date : new Date() } as Transaction;
}

/** Lógica pura (se prueba en scripts/test-tx-sync.mjs): ¿toca leer todo de nuevo? */
export function needsFullSync(state: SyncState | null, now: number, cachedCount: number, resetAt = 0): boolean {
  if (!state) return true;
  if (cachedCount === 0) return true;          // el celular no tiene nada guardado
  if (typeof state.count !== 'number') return true;  // de antes de contar: una lectura completa para empezar
  if (cachedCount < state.count) return true;  // la memoria del celular perdió movimientos
  if (now - state.full > FULL_EVERY_MS) return true;
  if (resetAt && resetAt > state.full) return true; // borró todo desde otro celular
  return false;
}

export interface TxSyncHandlers {
  onData: (list: Transaction[]) => void;
  onError: (e: Error) => void;
}

/** Empieza a mantener al día los movimientos de la persona. Devuelve la función para parar. */
export function startTxSync(uid: string, resetAt: number, h: TxSyncHandlers): () => void {
  const base = query(collection(db, 'fl_expenses'), where('userId', '==', uid));
  const map = new Map<string, Transaction>();
  let stopped = false;
  let unsub: (() => void) | null = null;
  let maxSeen = 0;
  let stopRetry: (() => void) | null = null;

  let counting = false; // solo se anota el total cuando ya se sabe que la lista está completa
  const publish = () => {
    if (stopped) return;
    const list = Array.from(map.values()).sort((a, b) => (b.date as Date).getTime() - (a.date as Date).getTime());
    h.onData(list);
    if (counting) { const s = readState(uid); if (s && s.count !== map.size) saveState(uid, { ...s, count: map.size }); }
  };
  const apply = (d: QueryDocumentSnapshot<DocumentData>) => {
    const data = d.data();
    if (!d.metadata.hasPendingWrites) maxSeen = Math.max(maxSeen, millis(data.updatedAt));
    if (data.deleted) map.delete(d.id); else map.set(d.id, toTx(d.id, data));
  };

  // Cambios hechos en este celular: a la pantalla de una vez
  const onLocal = (e: Event) => {
    const { id, data, merge } = (e as CustomEvent<TxLocalChange>).detail;
    if (!data) map.delete(id);
    else {
      const prev = merge ? map.get(id) : undefined;
      if (merge && !prev) return; // no lo tenemos: llegará por la escucha
      map.set(id, toTx(id, { ...(prev || {}), ...data }));
    }
    publish();
  };
  window.addEventListener(TX_LOCAL_EVENT, onLocal);

  const listenFrom = (since: number) => {
    if (stopped) return;
    const q = query(base, where('updatedAt', '>', Timestamp.fromMillis(Math.max(0, since - MARGIN_MS))));
    unsub = onSnapshot(q, snap => {
      snap.docChanges().forEach(c => apply(c.doc));
      if (maxSeen) {
        const s = readState(uid);
        if (s && maxSeen > s.last) saveState(uid, { ...s, last: maxSeen });
      }
      publish();
    }, err => {
      // Si falta el índice (o falla la consulta de "solo lo nuevo"), se escucha todo como antes:
      // cuesta más lecturas, pero la app nunca se queda sin datos.
      console.warn('FLOWI: sin "solo lo nuevo", se leen todos los movimientos', err);
      if (stopped) return;
      unsub = onSnapshot(base, snap => { snap.docChanges().forEach(c => { if (c.type === 'removed') map.delete(c.doc.id); else apply(c.doc); }); publish(); },
        e2 => h.onError(e2));
    });
  };

  (async () => {
    // 1) Lo guardado en el celular
    let cached: QueryDocumentSnapshot<DocumentData>[] = [];
    try { cached = (await getDocsFromCache(base)).docs; } catch { /* sin memoria local */ }
    if (stopped) return;
    cached.forEach(apply);
    const cachedCount = map.size; // sin los borrados
    if (cached.length) publish();

    // 2) ¿Lectura completa o solo lo nuevo?
    const state = readState(uid);
    const now = Date.now();
    if (needsFullSync(state, now, cachedCount, resetAt)) {
      const fullSync = async (): Promise<boolean> => {
        try {
          const snap = await getDocsFromServer(base);
          if (stopped) return true;
          const t = Date.now();
          map.clear(); maxSeen = 0;
          const purge: string[] = [];
          snap.docs.forEach(d => {
            apply(d);
            const data = d.data();
            if (data.deleted && t - millis(data.updatedAt) > PURGE_AFTER_MS) purge.push(d.id);
          });
          saveState(uid, { last: maxSeen, full: Math.max(t, resetAt + 1), count: map.size }); // + resetAt: por si el reloj del celular va atrasado
          counting = true;
          publish();
          purge.slice(0, 200).forEach(id => { deleteDoc(doc(db, 'fl_expenses', id)).catch(() => {}); });
          unsub?.(); unsub = null;
          listenFrom(maxSeen);
          return true;
        } catch { return false; }
      };
      if (!(await fullSync())) {
        // Sin internet o señal débil: se muestra lo guardado (puede estar incompleto) y se escucha lo nuevo,
        // pero se vuelve a intentar la lectura completa sola. Antes se quedaba incompleta hasta la próxima
        // apertura y los saldos salían inflados (faltaban gastos viejos). Ver flowi-sync-y-plan-historial.
        if (stopped) return;
        if (!cached.length) publish();
        listenFrom(state?.last || 0);
        let tries = 0;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const retry = async () => {
          if (timer) { clearTimeout(timer); timer = null; }
          if (stopped) return;
          if (await fullSync()) { window.removeEventListener('online', retry); return; }
          if (++tries < 20) timer = setTimeout(retry, Math.min(15000 * tries, 120000));
        };
        window.addEventListener('online', retry);
        timer = setTimeout(retry, 10000);
        stopRetry = () => { if (timer) clearTimeout(timer); window.removeEventListener('online', retry); };
      }
    } else {
      counting = true;
      if (!cached.length) publish();
      listenFrom(state!.last);
    }
  })();

  return () => {
    stopped = true;
    window.removeEventListener(TX_LOCAL_EVENT, onLocal);
    unsub?.();
    stopRetry?.();
  };
}
