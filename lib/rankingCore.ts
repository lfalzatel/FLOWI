// Cálculos del ranking del mes, sin Firebase (para poder probarlos: scripts/test-ranking.mjs).
// El servidor (functions/ranking.js) usa la misma regla de orden.

export interface RankEntry {
  uid: string;
  month: string;          // AAAA-MM
  days: string[];         // días del mes con al menos un registro
  count: number;          // = days.length
  visible: boolean;
  name: string;
  photo?: string | null;
  username?: string;
  lastDayAt?: { toMillis?: () => number } | null;
}

/** Cuántos ganan premio y cuántos días de Premium reciben (igual que en el servidor). */
export const PRIZE_PLACES = 3;
export const PRIZE_DAYS = 7;

/** Más días primero; si empatan, gana quien llegó primero a ese número. */
export function sortRank<T extends Pick<RankEntry, 'count' | 'lastDayAt'>>(list: T[]): T[] {
  const t = (x: T) => (x.lastDayAt?.toMillis ? x.lastDayAt.toMillis() : Number.MAX_SAFE_INTEGER);
  return [...list].sort((a, b) => (b.count || 0) - (a.count || 0) || t(a) - t(b));
}

/** Puesto de una persona (1, 2, 3…) dentro de una lista ya ordenada, o null si no está. */
export function placeOf(sorted: Pick<RankEntry, 'uid'>[], uid: string): number | null {
  const i = sorted.findIndex(e => e.uid === uid);
  return i >= 0 ? i + 1 : null;
}

/** Cuántos días le faltan para alcanzar al de arriba (0 si ya va primero o no está en la lista). */
export function daysToNext(sorted: Pick<RankEntry, 'uid' | 'count'>[], uid: string): number {
  const i = sorted.findIndex(e => e.uid === uid);
  if (i <= 0) return 0;
  return Math.max(1, (sorted[i - 1].count || 0) - (sorted[i].count || 0) + 1);
}

/** Días que quedan del mes (incluido hoy), para animar a seguir. */
export function daysLeftInMonth(now = new Date()): number {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return last - now.getDate() + 1;
}

/** Mes AAAA-MM movido n meses (n puede ser negativo). */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Ganadores de un mes (fl_rank_awards/{mes}). */
export interface RankWinner { uid: string; place: number; days: number; name: string; photo?: string | null; username?: string }
export interface RankAwardsMonth { month: string; winners: RankWinner[] }
export interface MedalRow { uid: string; name: string; photo?: string | null; gold: number; silver: number; bronze: number }

/** Medallero del año: medallas por persona, ordenado por oros, luego platas, luego bronces. */
export function medalTally(months: RankAwardsMonth[]): MedalRow[] {
  const by = new Map<string, MedalRow>();
  for (const m of months) for (const w of m.winners || []) {
    const r = by.get(w.uid) || { uid: w.uid, name: w.name, photo: w.photo, gold: 0, silver: 0, bronze: 0 };
    if (w.name) r.name = w.name;
    if (w.photo) r.photo = w.photo;
    if (w.place === 1) r.gold++; else if (w.place === 2) r.silver++; else if (w.place === 3) r.bronze++;
    by.set(w.uid, r);
  }
  return Array.from(by.values()).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.name.localeCompare(b.name));
}
