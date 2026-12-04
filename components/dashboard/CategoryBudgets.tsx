'use client';
import { currentLocale, tr } from '@/lib/i18n';

import { expandByItems } from '@/lib/receiptItems';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import { useState, useEffect, useMemo } from 'react';
import { doc } from 'firebase/firestore';
import { updateDoc } from '@/lib/db';
import { db } from '@/lib/firebase';
import { Transaction } from '@/lib/firestore';
import { Timestamp } from 'firebase/firestore';
import { AddExpenseModal } from '@/components/forms/AddExpenseModal';
import { formatCurrency } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';
import { CategoryIcon } from '@/components/CategoryIcon';
import { useCategories } from '@/hooks/useCategories';
import { CUSTOM_GROUP } from '@/lib/categories';
import { BUDGET_GROUP_ORDER, GROUP_BUDGET_CONFIG, PILLAR_STYLES, createCategoryResolver } from '@/lib/categoryGroups';
import { EXPENSE_CATEGORY_DEFS } from '@/lib/categories';
import { useData } from '@/components/DataProvider';
import { isBusinessTx } from '@/lib/business';
import { groupHistory, groupTargets } from '@/lib/groupTargets';
import { updateUserProfile } from '@/lib/firestore';
import { 
  Target, Plus, Edit3, Check, AlertTriangle, Sparkles, 
  ChevronDown, ChevronUp, Layers, ListFilter
} from 'lucide-react';

const VISIBLE_TRANSACTIONS = 8;

// Qué incluye cada grupo (las subcategorías del catálogo) y aclaraciones para no confundirse
const GROUP_INCLUDES: Record<string, string[]> = (() => {
  const out: Record<string, string[]> = {};
  for (const c of EXPENSE_CATEGORY_DEFS) (out[c.group] ||= []).push(c.label);
  return out;
})();
const GROUP_NOTES: Record<string, string> = {
  'Obligaciones': 'El pago de la tarjeta de crédito no suma aquí: lo que compraste con ella ya cuenta en su categoría (mercado, ropa…). Los abonos que haces en Deudas sí cuentan.',
  'Ahorro e inversión': 'Lo que pasas a un CDT o una cajita desde tus cuentas también cuenta como ahorro.',
  'Negocio': 'Los gastos del negocio no cuentan en tu presupuesto personal: se ven en Mi negocio.',
};

const toDate = (value: Transaction['date']) => (value instanceof Timestamp ? value.toDate() : new Date(value as any));

function formatShortDate(d: Date) {
  return `${d.getDate()} ${d.toLocaleDateString(currentLocale(), { month: 'short' }).replace('.', '')}`;
}

interface CategoryBudgetsProps {
  transactions: Transaction[];
  currency?: string;
  filterType?: string;
}

export function CategoryBudgets({ transactions: rawTransactions, currency = 'COP', filterType = 'month' }: CategoryBudgetsProps) {
  // Un recibo con productos de varias categorías cuenta cada parte en su categoría
  const transactions = useMemo(() => expandByItems(rawTransactions), [rawTransactions]);
  const { user, profile } = useAuth();
  const { allCategories } = useCategories();
  const resolveCategory = useMemo(() => createCategoryResolver(allCategories), [allCategories]);

  const globalBudget = profile?.budget || 0;

  // Metas de cada grupo según los últimos 3 meses (lib/groupTargets.ts), dentro del 50/30/20.
  // Los gastos del negocio no cuentan: no son gastos personales.
  const { transactions: allTx } = useData();
  const history = useMemo(() => {
    const personal = expandByItems(allTx).filter(t => !isBusinessTx(t));
    return groupHistory(personal, c => resolveCategory(c).group);
  }, [allTx, resolveCategory]);
  const manualGroups: Record<string, number> = (profile as any)?.groupBudgets || {};
  const targets = useMemo(() => groupTargets(globalBudget, history.avg, manualGroups),
    [globalBudget, history, JSON.stringify(manualGroups)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const [groupVal, setGroupVal] = useState('');
  const saveGroupTarget = (group: string, value: number | null) => {
    if (!user) return;
    const next = { ...manualGroups };
    if (value && value > 0) next[group] = value; else delete next[group];
    updateUserProfile(user.uid, { groupBudgets: next }).catch(e => console.warn('No se pudo guardar la meta:', e));
    setEditingGroup(null);
  };
  const [showEmpty, setShowEmpty] = useState(false);

  // Estados de acordeones
  const [openMainAccordion, setOpenMainAccordion] = useState(true); // DESPLEGADO POR DEFECTO
  const [openSubAccordion, setOpenSubAccordion] = useState(false);  // COLAPSADO POR DEFECTO

  // Presupuestos por subcategoría: se guardan en el perfil (users/{uid}.categoryBudgets) para que
  // no se pierdan al cambiar de celular. Antes vivían solo en este dispositivo (localStorage).
  const [localBudgets, setLocalBudgets] = useState<Record<string, number>>({});
  const budgets = profile?.categoryBudgets ?? localBudgets;
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [tempBudgetVal, setTempBudgetVal] = useState<string>('');

  // Detalle desplegable de una categoría principal y gasto abierto para editar
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('flowi_category_budgets');
      if (saved) setLocalBudgets(JSON.parse(saved));
    } catch (e) {
      console.warn('Error cargando presupuestos:', e);
    }
  }, []);

  // Migración única: si la cuenta aún no tiene presupuestos y este celular sí, se suben.
  // La copia local se deja como respaldo.
  useEffect(() => {
    if (!user || !profile || profile.categoryBudgets !== undefined) return;
    if (!Object.keys(localBudgets).length) return;
    updateDoc(doc(db, 'users', user.uid), { categoryBudgets: localBudgets })
      .catch(e => console.warn('No se pudieron subir los presupuestos:', e));
  }, [user, profile, localBudgets]);

  const saveBudgets = (updated: Record<string, number>) => {
    setLocalBudgets(updated);
    try {
      localStorage.setItem('flowi_category_budgets', JSON.stringify(updated));
    } catch (e) {}
    // updateDoc reemplaza el mapa completo, así un presupuesto borrado también se borra en la nube
    if (user) {
      updateDoc(doc(db, 'users', user.uid), { categoryBudgets: updated })
        .catch(e => console.warn('No se pudo guardar el presupuesto:', e));
    }
  };

  // 1. Gastos reales por subcategoría en el periodo filtrado
  const subcategoryExpenses = useMemo(() => {
    const expenses: Record<string, number> = {};
    transactions.forEach(t => {
      if (t.type === 'gasto' && t.category) {
        const { label } = resolveCategory(t.category);
        expenses[label] = (expenses[label] || 0) + (t.amount || 0);
      }
    });
    return expenses;
  }, [transactions, resolveCategory]);

  // 2. Gastos acumulados por Categoría Principal (grupos del catálogo, los mismos del selector)
  const mainCategoryExpenses = useMemo(() => {
    const expenses: Record<string, number> = {};
    Object.entries(subcategoryExpenses).forEach(([subcat, amount]) => {
      const group = resolveCategory(subcat).group;
      expenses[group] = (expenses[group] || 0) + amount;
    });
    return expenses;
  }, [subcategoryExpenses, resolveCategory]);

  // Gastos del periodo agrupados por categoría principal (para el detalle al tocar una tarjeta)
  const groupDetails = useMemo(() => {
    const details: Record<string, { transactions: Transaction[]; subcategories: Record<string, number> }> = {};
    transactions.forEach(t => {
      if (t.type !== 'gasto' || !t.category) return;
      const { label, group } = resolveCategory(t.category);
      const entry = details[group] ||= { transactions: [], subcategories: {} };
      entry.transactions.push(t);
      entry.subcategories[label] = (entry.subcategories[label] || 0) + (t.amount || 0);
    });
    Object.values(details).forEach(d => d.transactions.sort((a, b) => toDate(b.date).getTime() - toDate(a.date).getTime()));
    return details;
  }, [transactions, resolveCategory]);

  const toggleGroup = (group: string) => {
    setExpandedGroup(prev => (prev === group ? null : group));
    setShowAllTransactions(false);
  };

  // Personalizadas solo se muestra si tiene gastos en el período
  const mainCategoryNames = BUDGET_GROUP_ORDER.filter(
    name => name !== CUSTOM_GROUP || (mainCategoryExpenses[name] || 0) > 0
  );

  // Subcategorías históricas usadas
  const allSubcategoryNames = useMemo(() => {
    return Array.from(new Set([...Object.keys(subcategoryExpenses), ...Object.keys(budgets)]));
  }, [subcategoryExpenses, budgets]);

  // Primero los grupos con gastos; los que están en cero van al final, plegados
  const activeNames = mainCategoryNames.filter(n => (mainCategoryExpenses[n] || 0) > 0);
  const emptyNames = mainCategoryNames.filter(n => !((mainCategoryExpenses[n] || 0) > 0));

  const renderGroup = (mainCatName: string) => {
                const config = { ...GROUP_BUDGET_CONFIG[mainCatName], ...PILLAR_STYLES[GROUP_BUDGET_CONFIG[mainCatName].pillar] };
                const spent = mainCategoryExpenses[mainCatName] || 0;
                let rawTarget = targets[mainCatName]?.target ?? 0;

                // Escalar target según filtro temporal
                let target = rawTarget;
                if (filterType === 'day' && rawTarget > 0) {
                  target = Math.round(rawTarget / 30);
                } else if (filterType === 'week' && rawTarget > 0) {
                  target = Math.round(rawTarget / 4.33);
                }

                const percentage = target > 0 ? Math.min(Math.round((spent / target) * 100), 100) : 0;
                const isOverBudget = target > 0 && spent > target;

                let progressColor = 'bg-emerald-500';
                if (isOverBudget) {
                  progressColor = 'bg-red-500';
                } else if (percentage >= 80) {
                  progressColor = 'bg-yellow-500';
                }

                const isExpanded = expandedGroup === mainCatName;
                const detail = groupDetails[mainCatName];

                return (
                  <div key={mainCatName} className={`transition-all rounded-2xl border ${config.bg} t-sq`}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(mainCatName)}
                      aria-expanded={isExpanded}
                      className="w-full text-left p-3.5 active:scale-[0.99] transition-transform"
                    >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{config.icon}</span>
                        <div>
                          <p className={`text-xs font-bold t-hi`}>
                            {tr(mainCatName)}
                          </p>
                          <span className={`text-[9px] font-bold uppercase tracking-wider ${config.color}`}>
                            {tr(config.rule)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <span className="text-xs font-bold text-text-primary">
                            <AnimatedNumber value={spent} format={(n: number) => formatCurrency(n, currency)} />
                          </span>
                          {target > 0 && (
                            <span className="text-[10px] text-text-muted block">
                              Meta: <AnimatedNumber value={target} format={(n: number) => formatCurrency(n, currency)} />
                            </span>
                          )}
                        </div>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-text-muted shrink-0" /> : <ChevronDown className="w-4 h-4 text-text-muted shrink-0" />}
                      </div>
                    </div>

                    {/* Barra de progreso animada */}
                    {target > 0 ? (
                      <div className="space-y-1">
                        <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden relative">
                          <div 
                            className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>

                        <div className="flex justify-between items-center text-[10px]">
                          <span className={isOverBudget ? 'text-red-400 font-bold flex items-center gap-1' : 'text-text-muted'}>
                            {isOverBudget && <AlertTriangle className="w-3 h-3" />}
                            {tr('Gastado:')} <strong><AnimatedNumber value={percentage} format={(n: number) => `${Math.round(n)}%`} /></strong>
                          </span>
                          <span className="text-text-muted">
                            {isOverBudget
                              ? <>{tr('Excedido por')} <AnimatedNumber value={spent - target} format={(n: number) => formatCurrency(n, currency)} /></>
                              : <>{tr('Disponible:')} <AnimatedNumber value={target - spent} format={(n: number) => formatCurrency(n, currency)} /></>}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[10px] text-text-muted italic pt-1">
                        {mainCatName === 'Negocio' && globalBudget > 0
                          ? tr('No cuenta en tu presupuesto personal: míralo en Mi negocio.')
                          : tr('Configura tu Presupuesto Global Mensual para activar los estimados de la regla 50/30/20.')}
                      </p>
                    )}
                    </button>

                    {isExpanded && (
                      <div className={`px-3.5 pb-3.5 pt-1 space-y-3 border-t border-white/10 t-line`}>
                        {/* Qué incluye el grupo y su meta */}
                        <div className="pt-2 space-y-2">
                          {GROUP_INCLUDES[mainCatName] && (
                            <p className="text-[10px] text-text-muted leading-snug normal-case">
                              <b className="text-text-secondary">{tr('Incluye:')}</b> {GROUP_INCLUDES[mainCatName].map(l => tr(l)).join(', ')}.
                              {GROUP_NOTES[mainCatName] && <> {tr(GROUP_NOTES[mainCatName])}</>}
                            </p>
                          )}
                          {globalBudget > 0 && (editingGroup === mainCatName ? (
                            <div className="flex items-center gap-2">
                              <input autoFocus inputMode="numeric" value={groupVal} placeholder={String(rawTarget)}
                                     onChange={e => setGroupVal(e.target.value.replace(/[^\d]/g, ''))}
                                     className="flex-1 min-w-0 bg-glass border border-glass-border rounded-lg px-2 py-1.5 text-xs text-text-primary text-right focus:outline-none focus:border-accent" />
                              <button type="button" onClick={() => saveGroupTarget(mainCatName, Number(groupVal) || null)} className="px-2.5 py-1.5 text-[11px] font-semibold text-accent border border-accent/40 rounded-lg">{tr('Guardar')}</button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-[10px] text-text-muted normal-case">
                              <span>{targets[mainCatName]?.source === 'manual' ? tr('Meta fijada por ti') : targets[mainCatName]?.source === 'historia' ? tr('Meta según tus últimos 3 meses') : tr('Meta de referencia (aún no hay 3 meses de gastos)')}</span>
                              <span className="flex gap-2 shrink-0">
                                {targets[mainCatName]?.source === 'manual' && <button type="button" onClick={() => saveGroupTarget(mainCatName, null)} className="text-accent underline">{tr('Usar la automática')}</button>}
                                <button type="button" onClick={() => { setEditingGroup(mainCatName); setGroupVal(String(rawTarget || '')); }} className="text-accent underline">{tr('Cambiar meta')}</button>
                              </span>
                            </div>
                          ))}
                        </div>
                        {!detail ? (
                          <p className="text-[11px] text-text-muted text-center py-3">{tr('No hay gastos en esta categoría en el periodo.')}</p>
                        ) : (
                          <>
                            {/* En qué subcategorías se fue el dinero */}
                            <div className="space-y-1.5 pt-2">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">{tr('En qué se fue')}</p>
                              {Object.entries(detail.subcategories)
                                .sort((a, b) => b[1] - a[1])
                                .map(([subcat, amount]) => {
                                  const share = spent > 0 ? Math.round((amount / spent) * 100) : 0;
                                  return (
                                    <div key={subcat} className="flex items-center gap-2 text-[11px]">
                                      <CategoryIcon icon={subcat} label={subcat} className="w-5 h-5 text-sm flex items-center justify-center shrink-0" />
                                      <div className="flex-1 min-w-0">
                                        <div className="flex justify-between gap-2">
                                          <span className="truncate text-text-primary">{subcat}</span>
                                          <span className="shrink-0 font-semibold text-text-primary"><AnimatedNumber value={amount} format={(n: number) => formatCurrency(n, currency)} /></span>
                                        </div>
                                        <div className="h-1 mt-1 bg-white/10 rounded-full overflow-hidden">
                                          <div className="h-full bg-accent/70 rounded-full" style={{ width: `${share}%` }} />
                                        </div>
                                      </div>
                                      <span className="w-8 text-right text-[10px] text-text-muted shrink-0"><AnimatedNumber value={share} format={(n: number) => `${Math.round(n)}%`} /></span>
                                    </div>
                                  );
                                })}
                            </div>

                            {/* Gastos del periodo, del más reciente al más antiguo */}
                            <div className="space-y-1">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                Gastos ({detail.transactions.length})
                              </p>
                              {(showAllTransactions ? detail.transactions : detail.transactions.slice(0, VISIBLE_TRANSACTIONS)).map((t, i) => (
                                <button
                                  key={t.id || i}
                                  type="button"
                                  onClick={() => setTransactionToEdit(t)}
                                  className="w-full flex items-center gap-2 py-1.5 text-left text-[11px] hover:bg-white/5 rounded-lg px-1 -mx-1"
                                >
                                  <span className="w-12 shrink-0 text-text-muted normal-case">{formatShortDate(toDate(t.date))}</span>
                                  <span className="flex-1 min-w-0 truncate text-text-primary normal-case">
                                    {t.description || t.category}
                                    {t.merchant && <span className="text-text-muted"> · {t.merchant}</span>}
                                  </span>
                                  <span className="shrink-0 font-semibold text-text-primary"><AnimatedNumber value={t.amount} format={(n: number) => formatCurrency(n, currency)} /></span>
                                </button>
                              ))}
                              {detail.transactions.length > VISIBLE_TRANSACTIONS && (
                                <button
                                  type="button"
                                  onClick={() => setShowAllTransactions(!showAllTransactions)}
                                  className="w-full text-center text-[11px] font-semibold text-accent pt-1"
                                >
                                  {showAllTransactions ? tr('Ver menos') : tr('Ver todos ({a})', { a: detail.transactions.length })}
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
  };

  const handleStartEdit = (catName: string) => {
    setEditingCategory(catName);
    setTempBudgetVal(budgets[catName] ? budgets[catName].toString() : '');
  };

  const handleSaveBudget = (catName: string) => {
    const val = parseFloat(tempBudgetVal);
    const updated = { ...budgets };
    if (!isNaN(val) && val > 0) {
      updated[catName] = val;
    } else {
      delete updated[catName];
    }
    saveBudgets(updated);
    setEditingCategory(null);
  };

  return (
    <div className={`p-5 mb-6 glass-dropdown rounded-3xl t-sq t-mono`}>
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <Target className="w-5 h-5 text-accent animate-pulse" />
          <h3 className={`font-bold text-base t-title t-wide`}>
            {tr('Presupuestos Inteligentes por Categoría')}
          </h3>
        </div>
        <span className={`text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 text-text-muted t-tint t-acc t-mono`}>
          {tr('Regla 50/30/20')}
        </span>
      </div>

      <div className="space-y-4">
        {/* ========================================================= */}
        {/* ACORDEÓN 1: CATEGORÍAS PRINCIPALES (DESPLEGADO POR DEFECTO) */}
        {/* ========================================================= */}
        <div className={`overflow-hidden transition-all border glass-card rounded-2xl t-sq`}>
          <button
            type="button"
            onClick={() => setOpenMainAccordion(!openMainAccordion)}
            className={`w-full flex items-center justify-between p-4 text-left select-none transition-colors ${
              openMainAccordion ? 'bg-white/5 border-b border-white/10 t-line' : 'hover:bg-white/[0.02]'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-emerald-500/20 t-sq`}>
                <Layers className="w-4 h-4 text-emerald-400" />
              </div>
              <div>
                <p className={`text-sm font-bold t-title t-mono`}>
                  {tr('Categorías Principales')}
                </p>
                <p className={`text-[10px] text-text-muted t-mono t-muted`}>
                  {history.monthsWithData > 0 ? tr('Metas según tus gastos de los últimos 3 meses, con la regla 50 / 30 / 20') : tr('Presupuesto estimado según la regla 50 / 30 / 20')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">
                {tr('Abierto')}
              </span>
              {openMainAccordion ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
            </div>
          </button>

          {openMainAccordion && (
            <div className="p-4 space-y-3.5 bg-black/20">
              {activeNames.map(renderGroup)}
              {emptyNames.length > 0 && (
                <div className="pt-1">
                  <button type="button" onClick={() => setShowEmpty(v => !v)}
                          className="w-full flex items-center justify-between px-1 py-2 text-[11px] font-semibold text-text-muted">
                    <span>{tr('Sin gastos en este período ({n})', { n: emptyNames.length })}</span>
                    {showEmpty ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showEmpty && <div className="space-y-3.5">{emptyNames.map(renderGroup)}</div>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* ACORDEÓN 2: TODAS LAS SUBCATEGORÍAS (COLAPSADO POR DEFECTO) */}
        {/* ========================================================= */}
        <div className={`overflow-hidden transition-all border glass-card rounded-2xl t-sq`}>
          <button
            type="button"
            onClick={() => setOpenSubAccordion(!openSubAccordion)}
            className={`w-full flex items-center justify-between p-4 text-left select-none transition-colors ${
              openSubAccordion ? 'bg-white/5 border-b border-white/10 t-line' : 'hover:bg-white/[0.02]'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-purple-500/20 t-sq`}>
                <ListFilter className="w-4 h-4 text-purple-400" />
              </div>
              <div>
                <p className={`text-sm font-bold t-title t-mono`}>
                  {tr('Todas las Subcategorías Detalladas')}
                </p>
                <p className={`text-[10px] text-text-muted t-mono t-muted`}>
                  {tr('{n} subcategorías usadas en tu historial (con metas editables)', { n: allSubcategoryNames.length })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                openSubAccordion ? 'bg-purple-500/20 text-purple-400' : 'bg-white/10 text-text-muted'
              }`}>
                {openSubAccordion ? tr('Desplegado') : tr('Ver Todas')}
              </span>
              {openSubAccordion ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
            </div>
          </button>

          {openSubAccordion && (
            <div className="p-4 space-y-3 bg-black/20">
              {allSubcategoryNames.length === 0 ? (
                <p className="text-xs text-text-muted text-center py-4">
                  {tr('No hay subcategorías registradas en este período.')}
                </p>
              ) : (
                allSubcategoryNames.map(subcatName => {
                  const spent = subcategoryExpenses[subcatName] || 0;
                  const mainCatName = resolveCategory(subcatName).group;
                  const mainConfig = GROUP_BUDGET_CONFIG[mainCatName];
                  
                  // Meta calculada estimada o manual personalizada
                  const manualTarget = budgets[subcatName] || 0;
                  const isManual = manualTarget > 0;

                  let rawTarget = isManual 
                    ? manualTarget 
                    : globalBudget > 0 
                      ? Math.round(globalBudget * (mainConfig?.weight || 0.05) * 0.25)
                      : 0;

                  let target = rawTarget;
                  if (filterType === 'day' && rawTarget > 0) {
                    target = Math.round(rawTarget / 30);
                  } else if (filterType === 'week' && rawTarget > 0) {
                    target = Math.round(rawTarget / 4.33);
                  }

                  const percentage = target > 0 ? Math.min(Math.round((spent / target) * 100), 100) : 0;
                  const isOverBudget = target > 0 && spent > target;

                  let progressColor = 'bg-emerald-500';
                  if (isOverBudget) {
                    progressColor = 'bg-red-500';
                  } else if (percentage >= 80) {
                    progressColor = 'bg-yellow-500';
                  }

                  return (
                    <div 
                      key={subcatName}
                      className={`p-3 rounded-2xl transition-all bg-white/5 border border-white/10 t-sq`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <CategoryIcon icon={subcatName} label={subcatName} className="w-6 h-6 text-base flex items-center justify-center" />
                          <div>
                            <span className={`text-xs font-bold block t-hi`}>
                              {subcatName}
                            </span>
                            <span className="text-[9px] text-text-muted">
                              {isManual ? tr('🎯 Meta Manual') : tr('Est. {a}', { a: tr(mainCatName) })}
                            </span>
                          </div>
                        </div>

                        {editingCategory === subcatName ? (
                          <div className="flex items-center gap-1">
                            <input autoComplete="off" 
                              type="number"
                              placeholder={tr('Meta $')}
                              value={tempBudgetVal}
                              onChange={(e) => setTempBudgetVal(e.target.value)}
                              className="w-24 bg-black/50 border border-accent p-1 text-xs font-bold text-accent rounded focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveBudget(subcatName)}
                              className="p-1.5 bg-accent text-black rounded font-bold hover:opacity-90"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(subcatName)}
                            className="flex items-center gap-1.5 text-xs text-text-muted hover:text-accent transition-colors"
                          >
                            {target > 0 ? (
                              <span className="font-bold text-text-secondary">
                                Meta: <strong className="text-text-primary"><AnimatedNumber value={target} format={(n: number) => formatCurrency(n, currency)} /></strong>
                              </span>
                            ) : (
                              <span className="text-[11px] italic underline flex items-center gap-1">
                                <Plus className="w-3 h-3" /> {tr('Fichar Meta')}
                              </span>
                            )}
                            <Edit3 className="w-3.5 h-3.5 opacity-70 hover:opacity-100" />
                          </button>
                        )}
                      </div>

                      {/* Barra de progreso */}
                      {target > 0 && (
                        <div className="mt-2 space-y-1">
                          <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden relative">
                            <div 
                              className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
                              style={{ width: `${percentage}%` }}
                            />
                          </div>

                          <div className="flex justify-between items-center text-[10px]">
                            <span className={isOverBudget ? 'text-red-400 font-bold flex items-center gap-1' : 'text-text-muted'}>
                              {isOverBudget && <AlertTriangle className="w-3 h-3" />}
                              {tr('Gastado:')} <strong><AnimatedNumber value={spent} format={(n: number) => formatCurrency(n, currency)} /></strong> (<AnimatedNumber value={percentage} format={(n: number) => `${Math.round(n)}%`} />)
                            </span>
                            <span className="text-text-muted">
                              {isOverBudget
                                ? <>{tr('Excedido por')} <AnimatedNumber value={spent - target} format={(n: number) => formatCurrency(n, currency)} /></>
                                : <>{tr('Resta:')} <AnimatedNumber value={target - spent} format={(n: number) => formatCurrency(n, currency)} /></>}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {transactionToEdit && (
        <AddExpenseModal
          transactionToEdit={transactionToEdit}
          onClose={() => setTransactionToEdit(null)}
        />
      )}
    </div>
  );
}
