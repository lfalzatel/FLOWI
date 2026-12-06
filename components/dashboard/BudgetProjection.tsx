'use client';
import { currentLocale, tr } from '@/lib/i18n';

import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency } from '@/lib/format';
import { AlertCircle, CheckCircle2, Calculator, Calendar, Wallet, Info } from 'lucide-react';
import { Transaction, isFixedExpenseCategory } from '@/lib/firestore';
import { CategoryIcon } from '@/components/CategoryIcon';
import { findCatalogEntry } from '@/lib/categories';
import { AddExpenseModal } from '@/components/forms/AddExpenseModal';
import { getLocalDateString } from '@/lib/dateUtils';
import { getDailyBudget } from '@/lib/dailyBudget';
import { useInvestments } from '@/hooks/useInvestments';
import { useRealMoney } from '@/hooks/useRealMoney';
import { monthSavings } from '@/lib/investments';

import { MONEY_TEXT, toneOf } from '@/lib/moneyTone';
import { Sheet } from '@/components/ui';
interface Props {
  filterType: string;
  filterValue: string;
  transactions: Transaction[];
  onRefresh?: () => void;
  pendingCommitments?: number; // pagos fijos que faltan este mes (ver lib/commitments.ts)
}

export function BudgetProjection({ filterType, filterValue, transactions, onRefresh, pendingCommitments = 0 }: Props) {
  const { investments } = useInvestments();
  const realMoney = useRealMoney();
  const { profile } = useAuth();

  const [activeModal, setActiveModal] = useState<'fijos' | 'disponible' | 'diario' | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Bloquear scroll del body cuando el modal está abierto
  useEffect(() => {
    if (activeModal) {
      document.documentElement.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [activeModal]);

  if (filterType !== 'month') return null;

  const now = new Date();
  const currentMonthValue = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const isCurrentMonth = filterValue === currentMonthValue;

  // Filtrar estrictamente las transacciones que pertenecen al mes seleccionado (filterValue, ej: '2026-09')
  const monthTransactions = transactions.filter(t => {
    const d = t.date ? (typeof (t.date as any).toDate === 'function' ? (t.date as any).toDate() : new Date(t.date as any)) : new Date();
    const dateStr = getLocalDateString(d);
    return dateStr.startsWith(filterValue);
  });

  const gastosTx = monthTransactions.filter(t => t.type === 'gasto');
  const ingresosTx = monthTransactions.filter(t => t.type === 'ingreso');

  const totalIngresos = ingresosTx.reduce((sum, t) => sum + t.amount, 0);
  const baseLimit = totalIngresos > 0 ? totalIngresos : (profile?.budget || 0);

  // Clasificación de Gastos Fijos vs Variables
  const isFixedTx = (t: Transaction) => t.isFixed !== undefined ? t.isFixed : isFixedExpenseCategory(t.category);

  const fixedTransactionsList = gastosTx.filter(t => isFixedTx(t));
  const variableTransactionsList = gastosTx.filter(t => !isFixedTx(t));

  const gastosFijos = fixedTransactionsList.reduce((sum, t) => sum + t.amount, 0);
  const gastosVariables = variableTransactionsList.reduce((sum, t) => sum + t.amount, 0);
  const totalGastos = gastosFijos + gastosVariables;

  // Dinero Libre disponible
  const disponibleParaGastar = baseLimit - totalGastos;

  // Días y cuota
  const [yearStr, monthStr] = (filterValue || currentMonthValue).split('-');
  const year = parseInt(yearStr, 10) || now.getFullYear();
  const month = parseInt(monthStr, 10) || (now.getMonth() + 1);
  const daysInMonth = new Date(year, month, 0).getDate();

  const daysPassed = isCurrentMonth ? Math.max(1, now.getDate()) : daysInMonth;
  const diasRestantes = isCurrentMonth ? Math.max(1, daysInMonth - now.getDate() + 1) : 0;

  // La cuota diaria es la misma "cuota de hoy" de la tarjeta "Hoy puedes gastar": reserva primero
  // los compromisos por pagar y no descuenta lo gastado hoy (eso sale de la cuota de hoy)
  const compromisos = isCurrentMonth ? pendingCommitments : 0;
  const hoy = isCurrentMonth ? getDailyBudget(monthTransactions, profile?.budget || 0, compromisos, now, monthSavings(investments), realMoney) : null;
  const cuotaDiaria = hoy ? hoy.todayAllowance : 0;
  // Con cuentas creadas la cuota sale de la plata real de las cuentas y se reparte hasta el próximo ingreso
  // (lib/dailyBudget.ts, modo "cuentas"). Antes el texto mostraba la resta del mes (ingresos − gastos) y los
  // días del mes, y no cuadraba con la cuota: ahora se explica con los mismos números con que se calcula.
  const byAccounts = hoy?.mode === 'cuentas';
  const diasCuota = hoy ? hoy.daysLeft : diasRestantes;
  // Disponible libre con cuentas: la plata real que queda (igual que "Dinero disponible" del inicio) menos lo
  // que se aparta para tarjetas y compromisos. Ingresos − gastos del mes no cuadraba: los pagos a tarjetas
  // y lo que no se registra como gasto ya salieron de las cuentas.
  const libre = byAccounts && hoy ? hoy.cash - hoy.cardDebt - compromisos : disponibleParaGastar;
  const nextIncomeLabel = hoy?.nextIncome ? hoy.nextIncome.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long' }) : '';

  const promedioGastoDiarioActual = daysPassed > 0 ? (gastosVariables / daysPassed) : 0;
  const isWarning = byAccounts ? libre < 0 : baseLimit > 0 && disponibleParaGastar < 0;

  const formatDateLabel = (tDate: any) => {
    const d = tDate instanceof Date ? tDate : (tDate && typeof tDate.toDate === 'function') ? tDate.toDate() : new Date(tDate);
    return d.toLocaleDateString(currentLocale(), { day: '2-digit', month: 'short' });
  };

  return (
    <>
      {/* Un solo componente para Inicio y Presupuestos; en el tema verde usa la misma tarjeta que el resto de Inicio (esquinas abiertas) */}
      <div className={`mt-4 p-5 animate-fade-in-up transition-all glass-card rounded-3xl shadow-sm border border-glass-border t-sq t-mono`}>
        {/* Cabecera */}
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
              isWarning ? 'bg-orange-500/15 text-orange-400' : 'bg-accent/15 text-accent'
            }`}>
              <Calculator className="w-4 h-4" />
            </div>
            <div>
              <h4 className={`text-xs font-bold uppercase tracking-wider t-hi t-mono t-syne`}>
                {isCurrentMonth ? tr('Control y Proyección Mensual') : tr('Resumen del Mes')}
              </h4>
              <p className={`text-[11px] text-text-muted t-muted`}>
                {totalIngresos > 0 
                  ? tr('Base: Ingresos del mes ({a})', { a: formatCurrency(totalIngresos, profile?.currency) }) 
                  : profile?.budget 
                    ? tr('Base: Presupuesto ({a})', { a: formatCurrency(profile.budget, profile?.currency) }) 
                    : tr('Sin ingresos ni presupuesto configurado')
                }
              </p>
            </div>
          </div>

          {isCurrentMonth && (
            <div className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-accent/10 text-accent t-sq`}>
              <Calendar className="w-3 h-3" />
              <span>{tr('Quedan {n} días', { n: diasRestantes })}</span>
            </div>
          )}
        </div>

        {/* Grid de 3 Tarjetas Interactivas */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-4">
          {/* Tarjeta 1: Gastos Fijos */}
          <button
            type="button"
            onClick={() => setActiveModal('fijos')}
            className={`p-3 rounded-2xl text-left transition-all active:scale-[0.97] hover:border-orange-500/50 group ${
              'bg-white/5 border border-white/10 hover:bg-white/10 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] uppercase font-bold tracking-wider t-muted`}>
                {tr('Gastos Fijos')}
              </span>
              <Info className="w-3 h-3 text-orange-400 opacity-60 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className={`text-xs sm:text-sm font-bold truncate text-orange-400 t-mono t-syne`}>
              <AnimatedNumber value={gastosFijos} format={(n: number) => formatCurrency(n, profile?.currency)} />
            </p>
            <span className={`block text-[9px] mt-0.5 truncate text-text-muted t-muted`}>
              {tr('{n} ítems • Ver detalle', { n: fixedTransactionsList.length })}
            </span>
          </button>

          {/* Tarjeta 2: Disponible Libre */}
          <button
            type="button"
            onClick={() => setActiveModal('disponible')}
            className={`p-3 rounded-2xl text-left transition-all active:scale-[0.97] hover:border-emerald-500/50 group ${
              'bg-white/5 border border-white/10 hover:bg-white/10 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] uppercase font-bold tracking-wider t-muted`}>
                {tr('Disponible Libre')}
              </span>
              <Info className="w-3 h-3 text-emerald-400 opacity-60 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className={`text-xs sm:text-sm font-bold truncate ${
              libre < 0
                ? 'text-red-400 font-syne' 
                : 'text-emerald-400 font-syne t-acc t-mono'
            }`}>
              <AnimatedNumber value={libre} format={(n: number) => formatCurrency(n, profile?.currency)} />
            </p>
            <span className={`block text-[9px] mt-0.5 truncate text-text-muted t-muted`}>
              {tr('Fórmula y desglose')}
            </span>
          </button>

          {/* Tarjeta 3: Límite Diario */}
          <button
            type="button"
            onClick={() => setActiveModal('diario')}
            className={`p-3 rounded-2xl text-left transition-all active:scale-[0.97] hover:border-accent group ${
              'bg-accent/10 border border-accent/20 hover:bg-accent/20 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-accent">
                {tr('Límite Diario')}
              </span>
              <Info className="w-3 h-3 text-accent opacity-60 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className={`text-xs sm:text-sm font-bold truncate text-accent t-mono t-syne`}>
              {isCurrentMonth 
                ? <AnimatedNumber value={cuotaDiaria} format={(n: number) => formatCurrency(n, profile?.currency)} /> 
                : <AnimatedNumber value={baseLimit > 0 ? baseLimit / daysInMonth : 0} format={(n: number) => formatCurrency(n, profile?.currency)} />
              }
            </p>
            <span className="block text-[9px] mt-0.5 truncate text-accent/80">
              {isCurrentMonth ? tr('/ día restante') : tr('/ día prom.')}
            </span>
          </button>
        </div>

        {/* Banner Explicativo / Alerta */}
        <div className={`p-3.5 rounded-2xl flex items-start gap-2.5 ${
          isWarning
            ? 'bg-red-500/10 border border-red-500/20 text-red-400' 
            : baseLimit === 0 
              ? 'bg-blue-500/10 border border-blue-500/20 text-blue-400' 
              : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
        }`}>
          <div className="mt-0.5 flex-shrink-0">
            {isWarning ? (
              <AlertCircle className="w-4 h-4 text-red-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <p className={`text-[12px] leading-relaxed t-mono`}>
            {baseLimit === 0 ? (
              tr('Ingresa tus pagos del mes para habilitar el dinero libre disponible y tu presupuesto diario recomendado.')
            ) : isWarning && byAccounts && hoy ? (
              tr('Lo que tienes en tus cuentas ({a}) no alcanza para lo que debes apartar para tarjetas y compromisos: te faltan {b}. Procura no hacer gastos nuevos hasta tu próximo ingreso.', { a: formatCurrency(hoy.cash, profile?.currency), b: formatCurrency(-libre, profile?.currency) })
            ) : isWarning ? (
              tr('Has superado tus ingresos/presupuesto del mes por {a}. Procura restringir tus nuevos gastos variables.', { a: formatCurrency(Math.abs(disponibleParaGastar), profile?.currency) })
            ) : isCurrentMonth && hoy && byAccounts ? (
              <>
                {tr('Te quedan')} <strong><AnimatedNumber value={libre} format={(n: number) => formatCurrency(n, profile?.currency)} /></strong> {tr('libres')}: {tr('tienes')} <AnimatedNumber value={hoy.cash} format={(n: number) => formatCurrency(n, profile?.currency)} /> {tr('en tus cuentas')}{hoy.cardDebt > 0 && <>, {tr('apartas')} <AnimatedNumber value={hoy.cardDebt} format={(n: number) => formatCurrency(n, profile?.currency)} /> {tr('para tarjetas')}</>}{compromisos > 0 && <> {tr('y aún debes pagar')} <strong><AnimatedNumber value={compromisos} format={(n: number) => formatCurrency(n, profile?.currency)} /></strong> {tr('en compromisos')}</>}.{' '}
                {hoy.remainingToday < 0 && hoy.tomorrowAllowance !== null
                  ? <>{tr('Hoy ya superaste tu cuota de')} <AnimatedNumber value={cuotaDiaria} format={(n: number) => formatCurrency(n, profile?.currency)} />; {tr('desde mañana procura no pasar de')} <strong><AnimatedNumber value={hoy.tomorrowAllowance} format={(n: number) => formatCurrency(n, profile?.currency)} />{tr('/día')}</strong> {tr('hasta tu próximo ingreso ({d}).', { d: nextIncomeLabel })}</>
                  : <>{tr('Para llegar a tu próximo ingreso ({d}), tu gasto máximo sugerido es de', { d: nextIncomeLabel })} <strong><AnimatedNumber value={cuotaDiaria} format={(n: number) => formatCurrency(n, profile?.currency)} />{tr('/día')}</strong> {tr('durante')} <strong>{tr('{n} días', { n: diasCuota })}</strong>.</>}
              </>
            ) : isCurrentMonth && hoy && hoy.remainingToday < 0 && hoy.tomorrowAllowance !== null ? (
              <>
                {tr('Te quedan')} <strong><AnimatedNumber value={disponibleParaGastar} format={(n: number) => formatCurrency(n, profile?.currency)} /></strong> {tr('libres')}{compromisos > 0 && <> {tr('y aún debes pagar')} <strong><AnimatedNumber value={compromisos} format={(n: number) => formatCurrency(n, profile?.currency)} /></strong> {tr('en compromisos')}</>}. {tr('Hoy ya superaste tu cuota de')} <AnimatedNumber value={cuotaDiaria} format={(n: number) => formatCurrency(n, profile?.currency)} />; {tr('desde mañana procura no pasar de')} <strong><AnimatedNumber value={hoy.tomorrowAllowance} format={(n: number) => formatCurrency(n, profile?.currency)} />{tr('/día')}</strong> {tr('durante los')} <strong>{tr('{n} días restantes', { n: diasRestantes - 1 })}</strong>.
              </>
            ) : isCurrentMonth ? (
              <>
                {tr('Te quedan')} <strong><AnimatedNumber value={disponibleParaGastar} format={(n: number) => formatCurrency(n, profile?.currency)} /></strong> {tr('libres')}{compromisos > 0 && <> {tr('y aún debes pagar')} <strong><AnimatedNumber value={compromisos} format={(n: number) => formatCurrency(n, profile?.currency)} /></strong> {tr('en compromisos')}</>}. {tr('Para no superar tus ingresos, tu gasto máximo sugerido es de')} <strong><AnimatedNumber value={cuotaDiaria} format={(n: number) => formatCurrency(n, profile?.currency)} />{tr('/día')}</strong> {tr('durante los')} <strong>{tr('{n} días restantes', { n: diasRestantes })}</strong> {tr('del mes.')}
              </>
            ) : (
              disponibleParaGastar >= 0 
                ? tr('Cerraste este mes con un remanente positivo de {a}.', { a: formatCurrency(disponibleParaGastar, profile?.currency) })
                : tr('Cerraste este mes superando tu límite por {a}.', { a: formatCurrency(Math.abs(disponibleParaGastar), profile?.currency) })
            )}
          </p>
        </div>
      </div>

      {/* Modal Interactivo de Detalle RENDERIZADO VÍA PORTAL DIRECTO EN DOCUMENT.BODY */}
      {activeModal && (
        <Sheet variant="dialog" backdrop="theme" showClose onClose={() => setActiveModal(null)} z={100}
               className="max-w-md max-h-[90vh] overflow-y-auto sm:p-6 flex flex-col t-deep t-up">
            {/* Cabecera del Modal */}
            <div className="flex items-center pr-8 pb-4 border-b border-glass-border mb-4">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  activeModal === 'fijos' 
                    ? 'bg-orange-500/15 text-orange-400' 
                    : activeModal === 'disponible' 
                      ? 'bg-emerald-500/15 text-emerald-400' 
                      : 'bg-accent/15 text-accent'
                }`}>
                  {activeModal === 'fijos' && <Wallet className="w-5 h-5" />}
                  {activeModal === 'disponible' && <Calculator className="w-5 h-5" />}
                  {activeModal === 'diario' && <Calendar className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className={`font-bold font-syne text-lg text-text-primary t-mono t-acc`}>
                    {activeModal === 'fijos' && tr('Detalle de Gastos Fijos')}
                    {activeModal === 'disponible' && tr('Desglose de Disponible Libre')}
                    {activeModal === 'diario' && tr('Cálculo de Límite Diario')}
                  </h3>
                  <p className={`text-xs text-text-muted t-muted`}>
                    {activeModal === 'fijos' && tr('Obligaciones y suscripciones del mes')}
                    {activeModal === 'disponible' && tr('Balance de presupuesto libre')}
                    {activeModal === 'diario' && tr('Proyección para no superar ingresos')}
                  </p>
                </div>
              </div>
            </div>

            {/* CONTENIDO 1: GASTOS FIJOS */}
            {activeModal === 'fijos' && (
              <div className="space-y-4">
                <div className={`p-4 rounded-2xl bg-orange-500/10 border border-orange-500/20 t-tint`}>
                  <span className={`text-xs block font-semibold text-orange-400 t-acc`}>{tr('Total Gastos Fijos')}</span>
                  <p className={`text-2xl font-bold mt-1 text-orange-400 font-syne t-acc t-mono`}>
                    <AnimatedNumber value={gastosFijos} format={(n: number) => formatCurrency(n, profile?.currency)} />
                  </p>
                  <p className={`text-xs mt-1 t-sub`}>
                    Corresponde a {fixedTransactionsList.length} pagos recurrentes en este período.
                  </p>
                </div>

                <div className="space-y-2">
                  <h4 className={`text-xs font-bold uppercase tracking-wider text-text-muted t-sub`}>
                    {tr('Listado de Pagos Fijos')}
                  </h4>
                  {fixedTransactionsList.length === 0 ? (
                    <p className={`text-xs text-center py-6 text-text-muted t-muted`}>
                      {tr('No hay gastos fijos registrados en este mes.')}
                    </p>
                  ) : (
                    fixedTransactionsList.map((tx) => (
                      <div
                        key={tx.id || `${tx.category}-${tx.amount}`}
                        onClick={() => setEditingTx(tx)}
                        className={`p-3 rounded-2xl flex items-center justify-between cursor-pointer transition-all active:scale-[0.98] glass-card hover:bg-white/10 t-soft`}
                      >
                        <div className="flex items-center gap-3">
                          <CategoryIcon icon={(findCatalogEntry(tx.merchant || '') || findCatalogEntry(tx.category))?.icon || '🧾'} label={tx.category} className="w-8 h-8 text-xl flex items-center justify-center flex-shrink-0" />
                          <div>
                            <p className={`text-xs font-bold t-hi`}>{tx.category}</p>
                            <p className={`text-[10px] text-text-muted t-muted`}>
                              {tx.description || tr('Gasto Fijo')} • {formatDateLabel(tx.date)}
                            </p>
                          </div>
                        </div>
                        <span className={`text-xs font-bold text-orange-400 t-mono t-syne`}>
                          <AnimatedNumber value={tx.amount} format={(n: number) => formatCurrency(n, profile?.currency)} />
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* CONTENIDO 2: DISPONIBLE LIBRE (Fórmula Visual) */}
            {activeModal === 'disponible' && byAccounts && hoy && (
              <div className={`p-4 rounded-2xl space-y-2.5 bg-white/5 border border-white/10 t-line-30 t-mono`}>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-emerald-400 font-semibold">{tr('(+) En tus cuentas hoy')}</span>
                  <span className="font-bold text-emerald-400">+<AnimatedNumber value={hoy.cash} format={(n: number) => formatCurrency(n, profile?.currency)} /></span>
                </div>
                {hoy.cardDebt > 0 && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-orange-400 font-semibold">{tr('(-) Apartado para tarjetas')}</span>
                    <span className="font-bold text-orange-400">-<AnimatedNumber value={hoy.cardDebt} format={(n: number) => formatCurrency(n, profile?.currency)} /></span>
                  </div>
                )}
                {compromisos > 0 && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-orange-400 font-semibold">{tr('(-) Compromisos por pagar')}</span>
                    <span className="font-bold text-orange-400">-<AnimatedNumber value={compromisos} format={(n: number) => formatCurrency(n, profile?.currency)} /></span>
                  </div>
                )}
                <div className="pt-2.5 border-t border-white/10 flex justify-between items-center">
                  <span className={`text-xs font-bold uppercase t-hi`}>{tr('(=) Disponible libre')}</span>
                  <span className={`text-base font-bold ${libre < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    <AnimatedNumber value={libre} format={(n: number) => formatCurrency(n, profile?.currency)} />
                  </span>
                </div>
                <p className="text-[11px] text-text-muted leading-snug normal-case">
                  {tr('Es la plata real de tus cuentas, como "Dinero disponible" en el inicio. Este mes te entraron {a} y registraste gastos por {b}; la diferencia con tus cuentas son pagos a tarjetas, plata a CDT y movimientos que no son gastos.', { a: formatCurrency(totalIngresos, profile?.currency), b: formatCurrency(totalGastos, profile?.currency) })}
                </p>
              </div>
            )}
            {activeModal === 'disponible' && (
              <div className="space-y-4">
                {/* Caja de Fórmula Visual */}
                <div className={`${byAccounts ? 'hidden' : ''} p-4 rounded-2xl space-y-2.5 bg-white/5 border border-white/10 t-line-30 t-mono`}>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-emerald-400 font-semibold">{tr('(+) Ingresos del Mes')}</span>
                    <span className="font-bold text-emerald-400">+<AnimatedNumber value={totalIngresos} format={(n: number) => formatCurrency(n, profile?.currency)} /></span>
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <span className="text-orange-400 font-semibold">{tr('(-) Gastos Fijos')}</span>
                    <span className="font-bold text-orange-400">-<AnimatedNumber value={gastosFijos} format={(n: number) => formatCurrency(n, profile?.currency)} /></span>
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <span className="text-red-400 font-semibold">{tr('(-) Gastos Variables Acumulados')}</span>
                    <span className="font-bold text-red-400">-<AnimatedNumber value={gastosVariables} format={(n: number) => formatCurrency(n, profile?.currency)} /></span>
                  </div>

                  <div className="pt-2.5 border-t border-white/10 flex justify-between items-center">
                    <span className={`text-xs font-bold uppercase t-hi`}>
                      (=) Disponible Libre Restante
                    </span>
                    <span className={`text-base font-bold ${disponibleParaGastar < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                      <AnimatedNumber value={disponibleParaGastar} format={(n: number) => formatCurrency(n, profile?.currency)} />
                    </span>
                  </div>
                </div>

                {/* Lista de Gastos Variables */}
                <div className="space-y-2">
                  <h4 className={`text-xs font-bold uppercase tracking-wider text-text-muted t-sub`}>
                    Gastos Variables de Consumo Diario ({variableTransactionsList.length})
                  </h4>
                  {variableTransactionsList.length === 0 ? (
                    <p className={`text-xs text-center py-6 text-text-muted t-muted`}>
                      {tr('No has realizado gastos variables en este período.')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {variableTransactionsList.map((tx) => (
                        <div
                          key={tx.id || `${tx.category}-${tx.amount}`}
                          onClick={() => setEditingTx(tx)}
                          className={`p-2.5 rounded-xl flex items-center justify-between cursor-pointer transition-all active:scale-[0.98] glass-card hover:bg-white/10 t-soft`}
                        >
                          <div className="flex items-center gap-2.5">
                            <CategoryIcon icon={(findCatalogEntry(tx.merchant || '') || findCatalogEntry(tx.category))?.icon || '🧾'} label={tx.category} className="w-6 h-6 text-base flex items-center justify-center flex-shrink-0" />
                            <div>
                              <p className={`text-xs font-semibold t-hi`}>{tx.category}</p>
                              <p className={`text-[10px] text-text-muted t-muted`}>
                                {tx.description || tr('Gasto variable')} • {formatDateLabel(tx.date)}
                              </p>
                            </div>
                          </div>
                          <span className={`text-xs font-bold t-hi t-mono t-syne`}>
                            <AnimatedNumber value={tx.amount} format={(n: number) => formatCurrency(n, profile?.currency)} />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CONTENIDO 3: LÍMITE DIARIO */}
            {activeModal === 'diario' && (
              <div className="space-y-4">
                <div className={`p-4 rounded-2xl bg-accent/10 border border-accent/20 t-line-30`}>
                  <span className="text-xs block font-bold text-accent uppercase tracking-wider">{tr('Cuota Diaria Recomendada')}</span>
                  <p className={`text-3xl font-bold mt-1 text-accent t-mono t-syne`}>
                    <AnimatedNumber value={cuotaDiaria} format={(n: number) => formatCurrency(n, profile?.currency)} /> <span className="text-sm font-normal">{tr('/ día')}</span>
                  </p>
                  <p className={`text-xs mt-1 text-text-secondary t-sub`}>
                    {byAccounts
                      ? tr('Basado en la plata de tus cuentas, repartida en {n} días hasta tu próximo ingreso ({d}), contando hoy.', { n: diasCuota, d: nextIncomeLabel })
                      : tr('Basado en tus {n} días restantes del mes, contando hoy.', { n: diasRestantes })}
                    {hoy && hoy.spentToday > 0 && <> {tr('Hoy llevas')} <AnimatedNumber value={hoy.spentToday} format={(n: number) => formatCurrency(n, profile?.currency)} /> {tr('de esta cuota.')}</>}
                  </p>
                </div>

                {/* Así se calcula: la resta completa, para entender de dónde sale la cuota (y por qué puede ser $0) */}
                {(() => {
                  const fm = (n: number) => formatCurrency(n, profile?.currency);
                  const result = disponibleParaGastar - compromisos;
                  const line = (label: string, value: string, cls = 'text-text-primary', strong = false) => (
                    <div className={`flex justify-between items-baseline gap-3 text-xs py-1 ${strong ? 'border-t border-glass-border pt-2 mt-1 font-bold' : ''}`}>
                      <span className={strong ? 'text-text-primary' : 'text-text-secondary'}>{label}</span>
                      <span className={`tabular-nums whitespace-nowrap ${cls}`}>{value}</span>
                    </div>
                  );
                  if (byAccounts && hoy) {
                    const free = hoy.freeAtStartOfDay;
                    return (
                      <div className={`p-3 rounded-2xl bg-white/5 border border-white/5 t-soft`}>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">{tr('Así se calcula')}</p>
                        {line(tr('En tus cuentas'), `+ ${fm(hoy.cash)}`, MONEY_TEXT.pos)}
                        {hoy.cardDebt > 0 && line(tr('Apartado para tarjetas'), `− ${fm(hoy.cardDebt)}`, MONEY_TEXT.debt)}
                        {compromisos > 0 && line(tr('Compromisos por pagar'), `− ${fm(compromisos)}`, MONEY_TEXT.debt)}
                        {hoy.spentToday > 0 && line(tr('Gastos de hoy (cuentan en la cuota de hoy)'), `+ ${fm(hoy.spentToday)}`)}
                        {line(tr('Para repartir'), free < 0 ? `−${fm(-free)}` : fm(free), free < 0 ? MONEY_TEXT.neg : MONEY_TEXT.pos, true)}
                        {line(tr('Repartido en {a} días (hasta {d})', { a: diasCuota, d: nextIncomeLabel }), `÷ ${diasCuota}`)}
                        {line(tr('Cuota diaria'), tr('{a} / día', { a: fm(cuotaDiaria) }), cuotaDiaria > 0 ? MONEY_TEXT.pos : 'text-text-primary', true)}
                      </div>
                    );
                  }
                  return (
                    <div className={`p-3 rounded-2xl bg-white/5 border border-white/5 t-soft`}>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">{tr('Así se calcula')}</p>
                      {line(totalIngresos > 0 ? tr('Ingresos del mes') : tr('Tu presupuesto del mes'), `+ ${fm(baseLimit)}`, MONEY_TEXT.pos)}
                      {line(tr('Gastos fijos'), `− ${fm(gastosFijos)}`, MONEY_TEXT.neg)}
                      {line(tr('Gastos variables'), `− ${fm(gastosVariables)}`, MONEY_TEXT.neg)}
                      {compromisos > 0 && line(tr('Compromisos por pagar'), `− ${fm(compromisos)}`, MONEY_TEXT.debt)}
                      {line(tr('Te queda para el mes'), result < 0 ? `−${fm(-result)}` : fm(result), result < 0 ? MONEY_TEXT.neg : MONEY_TEXT.pos, true)}
                      {line(tr('Repartido en {a} días', { a: diasRestantes }), `÷ ${diasRestantes}`)}
                      {line(tr('Cuota diaria'), tr('{a} / día', { a: fm(cuotaDiaria) }), cuotaDiaria > 0 ? MONEY_TEXT.pos : 'text-text-primary', true)}
                      {result < 0 && (
                        <p className="text-[11px] text-amber-300 leading-snug mt-1.5">
                          {tr('Este mes ya gastaste {a} más de lo que te entró. Como no queda nada para repartir, la cuota es $0: cada gasto nuevo aumenta lo que te falta.', { a: fm(-result) })}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Métricas secundarias */}
                <div className="grid grid-cols-2 gap-2">
                  <div className={`p-3 rounded-xl bg-white/5 border border-white/5 t-soft`}>
                    <span className={`text-[10px] block font-semibold t-muted`}>
                      {tr('Gasto Diario Promedio Real')}
                    </span>
                    <p className={`text-sm font-bold mt-0.5 t-hi t-mono t-syne`}>
                      <AnimatedNumber value={promedioGastoDiarioActual} format={(n: number) => formatCurrency(n, profile?.currency)} /> / día
                    </p>
                    <span className={`text-[9px] text-text-muted t-muted`}>
                      En los últimos {daysPassed} días
                    </span>
                  </div>

                  <div className={`p-3 rounded-xl bg-white/5 border border-white/5 t-soft`}>
                    <span className={`text-[10px] block font-semibold t-muted`}>
                      {tr('Disponible Total')}
                    </span>
                    <p className={`text-sm font-bold mt-0.5 ${disponibleParaGastar < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                      <AnimatedNumber value={disponibleParaGastar} format={(n: number) => formatCurrency(n, profile?.currency)} />
                    </p>
                    <span className={`text-[9px] text-text-muted t-muted`}>
                      {compromisos > 0
                        ? tr('Menos {a} de compromisos por pagar', { a: formatCurrency(compromisos, profile?.currency) })
                        : tr('Para repartir en {a} días', { a: diasRestantes })}
                    </span>
                  </div>
                </div>

                {/* Recomendación inteligente */}
                <div className={`p-3.5 rounded-2xl flex items-start gap-2.5 ${
                  disponibleParaGastar < 0 
                    ? 'bg-red-500/10 border border-red-500/20 text-red-400' 
                    : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                }`}>
                  <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <p className="text-xs leading-relaxed">
                    {disponibleParaGastar < 0 
                      ? tr('⚠️ Has superado tu disponible mensual. Si haces nuevos gastos variables, aumentará tu déficit del mes.')
                      : hoy && hoy.remainingToday < 0 && hoy.tomorrowAllowance !== null
                        ? tr('⚠️ Hoy ya superaste tu cuota por {a}. Desde mañana, procura no pasar de {b} por día para cerrar el mes sin sobrepasar tus ingresos.', { a: formatCurrency(-hoy.remainingToday, profile?.currency), b: formatCurrency(hoy.tomorrowAllowance, profile?.currency) })
                        : tr('💡 Si mantienes tus gastos variables diarios por debajo de {a} cada día, cerrarás el mes sin sobrepasar tus ingresos.', { a: formatCurrency(cuotaDiaria, profile?.currency) })
                    }
                  </p>
                </div>
              </div>
            )}
        </Sheet>
      )}

      {/* Modal para editar transacción desde el detalle */}
      {editingTx && (
        <AddExpenseModal
          transactionToEdit={editingTx}
          onClose={() => setEditingTx(null)}
          onSuccess={() => {
            setEditingTx(null);
            onRefresh?.();
          }}
        />
      )}
    </>
  );
}
