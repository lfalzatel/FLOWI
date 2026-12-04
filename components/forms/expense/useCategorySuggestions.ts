import { useMemo } from 'react';
import type { CategoryOption } from '@/hooks/useCategories';
import type { Transaction } from '@/lib/firestore';
import { DEFAULT_FREQUENT, findCatalogEntry, getFrequent, getMerchantsForCategory, getRecent, type CatalogLang } from '@/lib/categories';
import { VISIBLE_MERCHANTS } from './styles';

const QUICK_SLOTS = 7;

// Categorías rápidas (las más usadas), recientes y lugares sugeridos para el formulario de gasto/ingreso
export function useCategorySuggestions({ type, category, merchant, transactions, expenseCategories, incomeCategories, usageVersion, lang }: {
  type: 'gasto' | 'ingreso';
  category: string;
  merchant: string;
  transactions: Transaction[];
  expenseCategories: CategoryOption[];
  incomeCategories: CategoryOption[];
  usageVersion: number; // cambia al crear o gestionar categorías, para recalcular
  lang: CatalogLang;
}) {
  const typedCategories = type === 'gasto' ? expenseCategories : incomeCategories;
  const usageBucket = `cat-${type}`;

  const getCategoryMeta = (label: string): CategoryOption => {
    return typedCategories.find(c => c.label === label)
      || findCatalogEntry(label)
      || { label, icon: '📝', color: '#6B7280' };
  };

  // Lo que registras en tu historial (últimos 90 días): más usadas y más recientes de este tipo
  const history = useMemo(() => {
    const since = Date.now() - 90 * 86_400_000;
    const counts: Record<string, number> = {};
    const recent: string[] = [];
    transactions.forEach(t => {
      if (t.type !== type || !t.category) return;
      const d = t.date instanceof Date ? t.date : t.date?.toDate?.();
      if (!d || d.getTime() < since) return;
      counts[t.category] = (counts[t.category] || 0) + 1;
      if (!recent.includes(t.category)) recent.push(t.category);
    });
    const frequent = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([label]) => label);
    return { frequent, recent };
  }, [transactions, type]);

  // Las 7 más usadas (historial, luego este dispositivo, luego sugeridas) + la elegida si no está
  const quickCategories = useMemo(() => {
    const available = new Set(typedCategories.map(c => c.label));
    const labels: string[] = [];
    [...history.frequent, ...getFrequent(usageBucket), ...DEFAULT_FREQUENT[type]].forEach(label => {
      if (available.has(label) && !labels.includes(label)) labels.push(label);
    });
    let quick = labels.slice(0, QUICK_SLOTS);
    if (category && !quick.includes(category)) quick = [category, ...quick.slice(0, QUICK_SLOTS - 1)];
    return quick.map(getCategoryMeta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedCategories, type, category, history, usageVersion]);

  const recentCategories = useMemo(
    () => Array.from(new Set([...getRecent(usageBucket), ...history.recent])),
    [usageBucket, history, usageVersion]
  );

  const merchantSuggestions = useMemo(() => {
    if (type !== 'gasto' || !category) return [];
    // Botones: solo comercios globales y del país del idioma (los de otros países se encuentran escribiendo)
    const catalog = getMerchantsForCategory(category, lang).map(m => m.label);
    const used = getFrequent(`merchant-${category}`);
    const labels = Array.from(new Set([...used, ...catalog]));
    // El lugar elegido siempre a la vista: si quedaba escondido detrás de '+N más' (p. ej. Alcanos al editar
    // una factura) pasa de primero
    const at = merchant ? labels.indexOf(merchant) : -1;
    if (at < 0 && merchant) labels.unshift(merchant);
    else if (at >= VISIBLE_MERCHANTS) { labels.splice(at, 1); labels.unshift(merchant); }
    return labels;
  }, [type, category, merchant, usageVersion, lang]);

  return { typedCategories, usageBucket, quickCategories, recentCategories, merchantSuggestions };
}
