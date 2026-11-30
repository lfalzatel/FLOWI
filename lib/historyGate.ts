// Historial de años anteriores: en el plan gratis se ve el año en curso (y en enero también diciembre,
// el mes que acaba de terminar). Lo anterior se ve con Premium. Descargar los datos en Excel siempre es
// gratis (Configuración › Datos y privacidad), por el derecho de cada persona a obtener su información.
import { getDateFromISOWeek } from '@/lib/dateUtils';

export type PeriodType = 'all' | 'month' | 'week' | 'day';

/** Desde qué fecha se ve gratis: 1 de enero, o el 1 del mes anterior si eso es antes (enero → diciembre). */
export function freeCutoff(now = new Date()): Date {
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return prevMonth < jan1 ? prevMonth : jan1;
}

/** Último instante del período elegido (null para "Todo"). */
export function periodEnd(type: PeriodType, value: string): Date | null {
  if (type === 'all' || !value) return null;
  if (type === 'month') {
    const [y, m] = value.split('-').map(Number);
    return new Date(y, m, 0, 23, 59, 59, 999);
  }
  if (type === 'day') {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999);
  }
  const monday = getDateFromISOWeek(value);
  return new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);
}

/**
 * ¿Este período está bloqueado en el plan gratis?
 * hasOlder: la persona tiene movimientos de antes de la fecha de corte (si no, "Todo" no esconde nada).
 */
export function isLockedPeriod(premium: boolean, type: PeriodType, value: string, hasOlder: boolean, now = new Date()): boolean {
  if (premium) return false;
  if (type === 'all') return hasOlder;
  const end = periodEnd(type, value);
  return !!end && end < freeCutoff(now);
}

/** Año del historial bloqueado (para el mensaje): el del período, o el anterior al corte. */
export function lockedYear(type: PeriodType, value: string, now = new Date()): number {
  const end = periodEnd(type, value);
  return end ? end.getFullYear() : freeCutoff(now).getFullYear() - (freeCutoff(now).getMonth() === 0 ? 1 : 0);
}

// Para abrir el aviso desde cualquier pantalla
export const HISTORY_LOCK_EVENT = 'flowi:history-lock';
export function showHistoryLock(year: number) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HISTORY_LOCK_EVENT, { detail: { year } }));
}
