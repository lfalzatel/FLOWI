'use client';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, Timestamp } from 'firebase/firestore';
import { Transaction, Debt } from '@/lib/firestore';
import { startTxSync } from '@/lib/txSync';
import { countUnpaidShares } from '@/lib/shared';

import { PowerAnimation, playUISound } from '@/components/dashboard/PowerAnimation';
import { DualTrajectoryBurstGlobal } from '@/components/dashboard/DualTrajectoryBurst';

interface DataContextType {
  transactions: Transaction[];
  debts: Debt[];
  loadingTransactions: boolean;
  loadingDebts: boolean;
  error: string | null;
}

const DataContext = createContext<DataContextType>({
  transactions: [],
  debts: [],
  loadingTransactions: true,
  loadingDebts: true,
  error: null,
});

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  // Si la persona borró todos sus registros (desde este u otro celular), se vuelve a leer todo
  const resetMs = (() => { const v: any = (profile as any)?.dataResetAt; return v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : Number(v) || 0; })();
  const resetAt = useRef(resetMs);
  resetAt.current = resetMs;
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [loadingDebts, setLoadingDebts] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).deferredPWAInstallPrompt = e;
      window.dispatchEvent(new CustomEvent('pwa-install-available'));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setDebts([]);
      setLoadingTransactions(false);
      setLoadingDebts(false);
      return;
    }

    setLoadingTransactions(true);
    setLoadingDebts(true);

    // Gastos e ingresos: lo guardado en el celular + solo lo nuevo de Firebase (lib/txSync.ts)
    const unsubscribeExpenses = startTxSync(user.uid, resetAt.current, {
      onData: (list) => { setTransactions(countUnpaidShares(list)); setLoadingTransactions(false); },
      onError: (err) => {
        console.error('Error fetching transactions:', err);
        setError(err.message);
        setLoadingTransactions(false);
      },
    });

    // Listen to Debts
    const debtsRef = collection(db, 'fl_debts');
    const debtsQuery = query(debtsRef, where('userId', '==', user.uid));
    
    const unsubscribeDebts = onSnapshot(
      debtsQuery,
      (snapshot) => {
        const debtsData = snapshot.docs.map((doc) => {
          const data = doc.data();
          const rawPayments = data.payments || [];
          
          const payments = rawPayments.map((p: any) => {
            let finalDate: Date;
            if (p.date instanceof Timestamp) {
              finalDate = p.date.toDate();
            } else if (p.date && typeof p.date === 'object' && 'seconds' in p.date) {
              finalDate = new Timestamp(p.date.seconds, p.date.nanoseconds).toDate();
            } else if (p.date) {
              finalDate = new Date(p.date);
            } else {
              finalDate = new Date();
            }
            return {
              ...p,
              date: finalDate,
            };
          });

          return {
            id: doc.id,
            ...data,
            payments,
            createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
          };
        }) as Debt[];

        debtsData.sort((a, b) => {
          const dateA = a.createdAt instanceof Date ? a.createdAt : new Date();
          const dateB = b.createdAt instanceof Date ? b.createdAt : new Date();
          return dateB.getTime() - dateA.getTime();
        });

        setDebts(debtsData);
        setLoadingDebts(false);
      },
      (err) => {
        console.error('Error fetching debts:', err);
        setError(err.message);
        setLoadingDebts(false);
      }
    );

    return () => {
      unsubscribeExpenses();
      unsubscribeDebts();
    };
  }, [user?.uid, resetMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // 🔊 Escuchador global de interfaz para reproducir el micro-feedback (Burbuja / Pop u opción elegida) en cualquier botón de la app
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let lastSoundTime = 0;

    const handleGlobalClick = (e: MouseEvent) => {
      const now = Date.now();
      if (now - lastSoundTime < 60) return; // 60ms throttle para evitar dobles clics

      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Detectar botón, enlace interactivo, rol button o input clickeable
      const clickable = target.closest(
        'button, [role="button"], a[href], input[type="submit"], input[type="button"], input[type="reset"]'
      );

      if (!clickable) return;

      // Ignorar si está deshabilitado
      if (
        (clickable as any).disabled ||
        clickable.getAttribute('aria-disabled') === 'true' ||
        clickable.classList.contains('disabled') ||
        clickable.classList.contains('pointer-events-none')
      ) {
        return;
      }

      // Ignorar elementos marcados para no reproducir sonido (ej. probador de sonido en configuración)
      if (clickable.closest('[data-no-ui-sound="true"]')) {
        return;
      }

      lastSoundTime = now;
      playUISound();
    };

    document.addEventListener('click', handleGlobalClick, { capture: true, passive: true });

    return () => {
      document.removeEventListener('click', handleGlobalClick, { capture: true });
    };
  }, []);

  return (
    <DataContext.Provider
      value={{
        transactions,
        debts,
        loadingTransactions,
        loadingDebts,
        error,
      }}
    >
      {children}
      <PowerAnimation />
      <DualTrajectoryBurstGlobal />
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);
