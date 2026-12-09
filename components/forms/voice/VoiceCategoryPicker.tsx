'use client';
import { useMemo } from 'react';
import { CategoryPickerSheet } from '@/components/forms/CategoryPickerSheet';
import type { useCategories } from '@/hooks/useCategories';
import type { Transaction } from '@/lib/firestore';

// Categoría de un movimiento leído (voz o recibo): la misma ventana de Nuevo gasto / Nuevo ingreso,
// con Recientes, grupos (Mercado, Comer fuera…), comercios y buscador.
export function VoiceCategoryPicker({ current, type, expenseCategories, incomeCategories, transactions, onPick, onClose }: {
  current: string;
  type: 'gasto' | 'ingreso';
  expenseCategories: ReturnType<typeof useCategories>['expenseCategories'];
  incomeCategories: ReturnType<typeof useCategories>['incomeCategories'];
  transactions: Transaction[];
  onPick: (label: string, merchant?: string) => void;
  onClose: () => void;
}) {
  // Recientes: las categorías de este tipo usadas en los últimos 90 días, la más reciente primero
  const recent = useMemo(() => {
    const since = Date.now() - 90 * 86_400_000;
    const list = transactions
      .filter(t => t.type === type && t.category)
      .map(t => ({ c: t.category, d: (t.date instanceof Date ? t.date : (t.date as any)?.toDate?.())?.getTime?.() || 0 }))
      .filter(x => x.d >= since)
      .sort((a, b) => b.d - a.d);
    return Array.from(new Set(list.map(x => x.c)));
  }, [transactions, type]);

  return (
    <CategoryPickerSheet type={type} categories={type === 'gasto' ? expenseCategories : incomeCategories}
                         selected={current} recent={recent} onSelect={onPick} onClose={onClose} />
  );
}
