'use client';
import { useEffect, useState } from 'react';
import { collection, query, where, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { Investment, addInvestmentFundings } from '@/lib/firestore';
import { pendingAutoDeposits, sortInvestments } from '@/lib/investments';

let invMemo: { uid: string; investments: Investment[] } | null = null; // para no volver a "cargar" al cambiar de pantalla
const autoSent = new Set<string>(); // aportes automáticos ya enviados en esta sesión (inversión:mes)

export function useInvestments() {
  const { user } = useAuth();
  const [investments, setInvestments] = useState<Investment[]>(() => invMemo?.investments ?? []);
  const [loading, setLoading] = useState(() => !invMemo);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setInvestments([]);
      setLoading(false);
      return;
    }
    if (invMemo?.uid !== user.uid) setLoading(true);
    // Sin orderBy para no requerir índices compuestos; se ordena en el cliente
    const q = query(collection(db, 'fl_investments'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => {
        const docData = d.data();
        return {
          id: d.id,
          ...docData,
          createdAt: docData.createdAt instanceof Timestamp ? docData.createdAt.toDate() : docData.createdAt,
        } as Investment;
      });
      setInvestments(sortInvestments(data));
      // Ahorro programado: registra los aportes del mes que ya tocaban (sin repetir, ver addInvestmentFundings)
      for (const inv of data) {
        const list = pendingAutoDeposits(inv).filter(f => !autoSent.has(`${inv.id}:${f.auto}`));
        if (!inv.id || !list.length) continue;
        list.forEach(f => autoSent.add(`${inv.id}:${f.auto}`));
        addInvestmentFundings(inv.id, list).catch(err => console.error('Error registering auto deposit:', err));
      }
      invMemo = { uid: user.uid, investments: sortInvestments(data) };
      setError(null);
      setLoading(false);
    }, (err) => {
      console.error('Error listening to investments:', err);
      setError(err.code === 'permission-denied' ? 'permission-denied' : 'unknown');
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  return { investments, loading, error };
}
