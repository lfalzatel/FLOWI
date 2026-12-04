'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useReminders } from '@/hooks/useReminders';
import { useDebts } from '@/hooks/useDebts';
import { Transaction, updateReminder } from '@/lib/firestore';
import { getCommitments } from '@/lib/commitments';

// Compromisos pendientes del mes actual (gastos fijos habituales + recordatorios de pago)
export function useCommitments(transactions: Transaction[]) {
  const { profile } = useAuth();
  const { reminders, loading } = useReminders();
  const { debts } = useDebts();
  const skips = profile?.commitmentSkips;
  const summary = useMemo(
    () => getCommitments(transactions, reminders, skips || [], new Date(), debts),
    [transactions, reminders, skips, debts],
  );
  // El valor del recordatorio sigue al último pago (escribiste 11 mil y la factura ya va en 17 mil):
  // se guarda en el recordatorio, una vez por cambio, para que la campana y la lista también lo muestren
  const saved = useRef(new Set<string>());
  useEffect(() => {
    if (loading) return;
    for (const u of summary.amountUpdates) {
      const k = `${u.id}:${u.amount}`;
      if (saved.current.has(k)) continue;
      saved.current.add(k);
      updateReminder(u.id, { amount: u.amount }).catch(err => console.error('Error updating reminder amount:', err));
    }
  }, [summary.amountUpdates, loading]);
  return { ...summary, loading };
}
