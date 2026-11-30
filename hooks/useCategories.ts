import { useState, useEffect, useMemo } from 'react';
import { categoryAvailable, isCatalogLabel } from '@/lib/categories';
import { useT } from '@/lib/i18n';
import { useData } from '@/components/DataProvider';
import { useAuth } from './useAuth';
import { CustomCategory, BASE_CATEGORIES } from '@/lib/firestore';
import { CUSTOM_GROUP, MERCHANTS, TransactionKind } from '@/lib/categories';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';

export interface CategoryOption {
  label: string;
  icon: string;
  color: string;
  isCustom?: boolean;
  id?: string;
  group?: string;
  // Sin tipo = sirve tanto para gastos como para ingresos (categorías personalizadas)
  type?: TransactionKind;
}

// Variables en memoria a nivel de módulo para almacenar el estado y los listeners compartidos
let sharedCustomCategories: CustomCategory[] = [];
let sharedListeners: Array<(cats: CustomCategory[]) => void> = [];
let unsubscribeShared: (() => void) | null = null;
let currentUserId: string | null = null;

export function useCategories() {
  const { user, profile } = useAuth();
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>(sharedCustomCategories);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setCustomCategories([]);
      sharedCustomCategories = [];
      setLoading(false);
      return;
    }

    // Si el usuario cambia, limpiamos la suscripción previa
    if (currentUserId !== user.uid) {
      if (unsubscribeShared) {
        unsubscribeShared();
        unsubscribeShared = null;
      }
      currentUserId = user.uid;
      sharedCustomCategories = [];
    }

    // Registrar este componente como un listener del estado
    const listener = (cats: CustomCategory[]) => {
      setCustomCategories(cats);
      setLoading(false);
    };
    sharedListeners.push(listener);

    // Si no hay una suscripción activa a Firestore, la creamos
    if (!unsubscribeShared) {
      setLoading(true);
      const categoriesRef = collection(db, 'fl_customCategories');
      const q = query(categoriesRef, where('userId', '==', user.uid));

      unsubscribeShared = onSnapshot(q, (querySnapshot) => {
        const data = querySnapshot.docs.map(doc => ({ 
          id: doc.id, 
          ...doc.data() 
        })) as CustomCategory[];
        
        sharedCustomCategories = data;
        // Notificar a todos los hooks activos del cambio de datos
        sharedListeners.forEach(l => l(data));
      }, (error) => {
        console.error('Error fetching custom categories in real-time:', error);
        sharedListeners.forEach(l => l([]));
      });
    } else {
      // Si ya hay una suscripción activa, cargamos los datos que tenemos inmediatamente
      setCustomCategories(sharedCustomCategories);
      setLoading(false);
    }

    return () => {
      // Remover este listener al desmontar el componente
      sharedListeners = sharedListeners.filter(l => l !== listener);
      // Si ya no quedan componentes escuchando, limpiamos la conexión con Firebase
      if (sharedListeners.length === 0 && unsubscribeShared) {
        unsubscribeShared();
        unsubscribeShared = null;
        currentUserId = null;
      }
    };
  }, [user]);

  // Combine base categories with custom ones for dropdowns
  // Solo las de su país/idioma y sus tipos de negocio; las que ya usó se quedan siempre
  const { lang } = useT();
  const { transactions } = useData();
  const usedKey = transactions.length ? `${transactions.length}` : '';
  const used = useUsedLabels(transactions, usedKey);
  const visibleBaseCategories = BASE_CATEGORIES.filter(
    cat => !profile?.hiddenCategories?.includes(cat.label)
      && (used.has(cat.label) || categoryAvailable(cat, lang, profile?.businessTypes))
  );

  const allCategoriesMap = new Map<string, CategoryOption>();

  visibleBaseCategories.forEach(cat => {
    allCategoriesMap.set(cat.label, { ...cat });
  });

  customCategories.forEach(cat => {
    if (isCatalogLabel(cat.label)) return;
    allCategoriesMap.set(cat.label, {
      label: cat.label,
      icon: cat.icon,
      color: cat.color,
      isCustom: true,
      id: cat.id,
      group: CUSTOM_GROUP
    });
  });

  const allCategories: CategoryOption[] = Array.from(allCategoriesMap.values())
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

  const expenseCategories = allCategories.filter(cat => !cat.type || cat.type === 'gasto');
  const incomeCategories = allCategories.filter(cat => !cat.type || cat.type === 'ingreso');

  // Comercios como opciones seleccionables (útil para recordatorios de pagos: EPM, Netflix, etc.)
  const merchantOptions: CategoryOption[] = MERCHANTS.map(({ label, icon, color }) => ({ label, icon, color }));

  return {
    customCategories,
    allCategories,
    expenseCategories,
    incomeCategories,
    merchantOptions,
    loading,
    refreshCategories: () => {} // Kept for backwards compatibility
  };
}

// Categorías que la persona ya usó (para no esconderlas aunque no sean de su país o negocio)
function useUsedLabels(transactions: { category?: string }[], key: string): Set<string> {
  return useMemo(() => new Set(transactions.map(t => t.category || '')), [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
