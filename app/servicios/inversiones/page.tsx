'use client';
import { useTourAction } from '@/components/tour/useTourEdit';
import { currentLocale, tr } from '@/lib/i18n';
import { AnimatedNumber } from '@/components/dashboard/AnimatedNumber';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Plus, Landmark, Pencil, CalendarClock, TrendingUp, TrendingDown, RefreshCw, CheckCircle2, Info, ArrowDownToLine, ArrowUpFromLine, Scale, PiggyBank, LineChart, Umbrella } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useInvestments } from '@/hooks/useInvestments';
import { useAccounts } from '@/hooks/useAccounts';
import { AccountPicker } from '@/components/accounts/AccountPicker';
import { formatMoneyInput, parseMoneyInput } from '@/components/accounts/AccountModals';
import { BankLogo } from '@/components/accounts/BankPickerSheet';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { InvestmentFormModal } from '@/components/investments/InvestmentFormModal';
import { InvestmentMovements } from '@/components/investments/InvestmentMovements';
import { SavingsFormModal } from '@/components/investments/SavingsFormModal';
import { InvestmentKindSheet, KIND_ICON } from '@/components/investments/InvestmentKindSheet';
import { Investment, InvestmentKind, addExpense, deleteExpense, deleteInvestment, updateInvestment } from '@/lib/firestore';
import { useExpenses } from '@/hooks/useExpenses';
import { accountFor } from '@/lib/accounts';
import { cdtExpenseMatches, CdtExpenseMatch } from '@/lib/cdtExpenses';
import { defaultCurrency, formatCurrency } from '@/lib/format';
import { KIND_INFO, dayKey, depositPatch, formatDay, monthlyDates, investmentStatus, investmentValue, kindOf, parseDay, portfolioSummary, whenText } from '@/lib/investments';


import { MONEY_TEXT, toneOf } from '@/lib/moneyTone';
import { PageTourButton } from '@/components/tour/PageTourButton';
import { useCurrencySymbol } from '@/hooks/useCurrencySymbol';
import { CalcAmountInput } from '@/components/forms/CalcAmountInput';
import { Sheet } from '@/components/ui';
import { DateInput } from '@/components/ui/DateTimePicker';
const nameOf = (inv: Investment) => kindOf(inv) === 'cdt' ? `CDT ${inv.bank}` : inv.note ? `${inv.note}` : inv.bank;

export default function InversionesPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const sym = useCurrencySymbol(); // símbolo de la moneda en los campos de dinero
  const { investments, loading, error } = useInvestments();
  const currency = profile?.currency || defaultCurrency();

  const [choosingKind, setChoosingKind] = useState(false);
  const [newKind, setNewKind] = useState<InvestmentKind | null>(null);
  // Tutorial: abre el menú de tipos y el formulario de un CDT para mostrarlos mientras los explica
  useTourAction('inv-kind', () => { setChoosingKind(true); return true; }, () => setChoosingKind(false));
  useTourAction('inv-form', () => { setNewKind('cdt'); return true; }, () => setNewKind(null));
  const [editing, setEditing] = useState<Investment | null>(null);
  const [renewing, setRenewing] = useState<Investment | null>(null);
  const [closing, setClosing] = useState<Investment | null>(null);
  const [deleting, setDeleting] = useState<Investment | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const { accounts } = useAccounts();
  // Gastos que en realidad fueron la apertura de un CDT: se ofrecen pasar al CDT (no son gasto)
  const { transactions } = useExpenses();
  const [cdtSkip, setCdtSkip] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('flowi:cdtSkip') || '[]'); } catch { return []; }
  });
  const [movingCdt, setMovingCdt] = useState<string | null>(null);
  const cdtMatches = useMemo(() => cdtExpenseMatches(transactions, investments, cdtSkip), [transactions, investments, cdtSkip]);
  const skipCdt = (id: string) => {
    const next = [...cdtSkip, id];
    setCdtSkip(next);
    try { localStorage.setItem('flowi:cdtSkip', JSON.stringify(next)); } catch {}
  };
  async function moveToCdt({ tx, inv }: CdtExpenseMatch) {
    if (!tx.id || !inv.id || movingCdt) return;
    setMovingCdt(tx.id);
    try {
      // Sale de la misma cuenta que el gasto y en la misma fecha: el saldo no cambia, pero deja de ser gasto
      const date = tx.date instanceof Date ? tx.date : (tx.date as any)?.toDate ? (tx.date as any).toDate() : new Date(tx.date as any);
      await updateInvestment(inv.id, { fundings: [...(inv.fundings || []), { at: date.toISOString(), amount: tx.amount, accountId: accountFor(tx, accounts), kind: 'apertura' }] });
      await deleteExpense(tx.id);
    } finally {
      setMovingCdt(null);
    }
  }
  const hasAccounts = accounts.some(a => !a.archived);
  const [closeAccount, setCloseAccount] = useState<string | null | undefined>(undefined);
  // Depositar / retirar / ajustar saldo / actualizar valor (ahorro, fondos y pensión)
  const [moving, setMoving] = useState<{ inv: Investment; mode: 'deposito' | 'retiro' | 'ajuste' } | null>(null);
  const [moveAmount, setMoveAmount] = useState('');
  const [moveAccount, setMoveAccount] = useState<string | null | undefined>(undefined);
  const [moveSaving, setMoveSaving] = useState(false);
  // Fecha del depósito o retiro (puede ser pasada: abonos que ya se hicieron) y cuántas cuotas mensuales iguales
  const [moveDate, setMoveDate] = useState(dayKey(new Date()));
  const [moveCount, setMoveCount] = useState('1');

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
  }, [authLoading, user, router]);

  const summary = useMemo(() => portfolioSummary(investments), [investments]);
  const closed = investments.filter(i => i.status === 'cerrado');
  const hasCdt = summary.active.some(i => kindOf(i) === 'cdt');

  const card = 'glass-card rounded-3xl t-flat';
  const fmt = (n: number) => formatCurrency(n, currency);
  const primaryBtn = `flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold active:scale-95 transition-all rounded-2xl bg-gradient-to-br from-accent to-accent-dim t-on-accent shadow-lg shadow-accent/20 t-sq t-tint t-edge t-acc t-up t-xs`;
  const ghost = `flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold border transition-all active:scale-95 rounded-xl border-glass-border text-text-secondary hover:text-text-primary hover:bg-glass t-sq t-line-40 t-acc`;
  const openEdit = (inv: Investment) => { setEditing(inv); setNewKind(null); };

  async function closeInvestment(inv: Investment, registerIncome: boolean) {
    if (!inv.id || !user) return;
    const s = investmentStatus(inv);
    const at = parseDay(inv.maturityDate) > new Date() ? new Date() : parseDay(inv.maturityDate);
    const acc = closeAccount ?? null;
    await updateInvestment(inv.id, {
      status: 'cerrado', closedAt: new Date().toISOString(),
      // El capital (y los intereses, si no se registran como ingreso) vuelven a la cuenta
      payouts: [...(inv.payouts || []), { at: at.toISOString(), amount: inv.amount + (registerIncome ? 0 : s.netInterest), accountId: acc, kind: 'pago' }],
      history: [...(inv.history || []), {
        startDate: inv.startDate, maturityDate: inv.maturityDate, amount: inv.amount,
        rateEA: inv.rateEA, interest: s.interest, outcome: 'pagado',
      }],
    });
    if (registerIncome && s.netInterest > 0) {
      await addExpense({
        userId: user.uid, type: 'ingreso', amount: s.netInterest, category: 'Rendimientos / intereses',
        description: `Intereses CDT ${inv.bank}`, date: at, isFixed: false,
        ...(acc ? { accountId: acc } : {}),
      });
    }
    setClosing(null);
    setCloseAccount(undefined);
  }

  async function saveMove() {
    if (!moving?.inv.id) return;
    const { inv, mode } = moving;
    const id = inv.id as string;
    const value = parseMoneyInput(moveAmount);
    if (value <= 0 || moveSaving || (mode !== 'ajuste' && hasAccounts && moveAccount === undefined)) return;
    setMoveSaving(true);
    try {
      const now = new Date();
      const k = kindOf(inv);
      const v = investmentValue(inv, now);
      if (mode === 'ajuste') {
        // Ahorro: el saldo real de hoy pasa a ser la nueva base. Fondos: nuevo valor actual.
        // Queda en el historial: de cuánto a cuánto
        const adjustments = [...(inv.adjustments || []), { at: now.toISOString(), from: Math.round(v.value * 100) / 100, to: value }];
        if (k === 'ahorro') await updateInvestment(id, { amount: value, startDate: dayKey(now), adjustments });
        else await updateInvestment(id, { currentValue: value, valueAt: now.toISOString(), adjustments });
      } else if (mode === 'deposito') {
        await updateInvestment(id, depositPatch(inv, value, moveAccount ?? null, now, monthlyDates(moveDate, Number(moveCount) || 1, now)));
      } else {
        const at = moveDate === dayKey(now) ? now : new Date(`${moveDate}T12:00:00`);
        const data: Partial<Investment> = { payouts: [...(inv.payouts || []), { at: at.toISOString(), amount: value, accountId: moveAccount ?? null, kind: mode }] };
        if (k !== 'ahorro') data.currentValue = Math.max(0, v.value - value);
        await updateInvestment(id, data);
      }
      setMoving(null);
      setMoveAmount('');
      setMoveAccount(undefined);
    } finally {
      setMoveSaving(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 max-w-2xl mx-auto w-full p-4 pb-32 space-y-5 animate-fade-in-up t-mono`}>
        {/* El título se ve completo (si no cabe, baja a una segunda línea); los botones a la derecha */}
        <div className="flex items-center gap-2">
          <Link href="/servicios" aria-label={tr('Volver a Servicios')} className={`p-2 -ml-2 shrink-0 bg-glass border border-glass-border rounded-full text-text-primary t-sq t-line-30 t-acc`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <h1 className={`flex-1 min-w-0 text-xl sm:text-2xl font-bold leading-tight break-words font-syne text-text-primary t-title t-wide`}>{tr('Ahorro e inversiones')}</h1>
          <PageTourButton id="inversiones" compact />
          {investments.length > 0 && <button onClick={() => setChoosingKind(true)} className={`${primaryBtn} shrink-0`}><Plus className="w-4 h-4" /> {tr('Nueva')}</button>}
        </div>

        {error === 'permission-denied' && (
          <div className="p-4 text-sm rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-500">
            La base de datos todavía no permite leer inversiones. Hay que publicar las reglas de <b>fl_investments</b>.
          </div>
        )}

        {/* Resumen */}
        <section className={`${card} p-5`} data-tour="inv-summary">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-accent/15 flex items-center justify-center"><TrendingUp className="w-4 h-4 text-accent" /></div>
              <span className={`text-xs font-medium text-text-secondary t-muted t-up t-wide`}>{tr('Tienes ahorrado e invertido')}</span>
            </div>
            <button onClick={() => setShowHelp(v => !v)} aria-label={tr('¿Cómo se calcula?')} className="p-1 text-text-muted hover:text-text-primary"><Info className="w-4 h-4" /></button>
          </div>
          <p className={`font-bold text-[clamp(24px,8vw,34px)] leading-none text-accent font-syne t-syne`}><AnimatedNumber value={summary.invested} format={fmt} /></p>
          {summary.active.length > 0 && (
            <p className="text-xs text-text-muted mt-1">
              {summary.active.length === 1 ? tr('en 1 lugar') : tr('en {n} lugares', { n: summary.active.length })}{summary.avgRate ? tr(' · tasa promedio {a}% E.A.', { a: summary.avgRate.toFixed(2).replace('.', ',') }) : ''}
            </p>
          )}
          {summary.active.length > 0 && (
            <div className={`mt-4 pt-4 border-t border-glass-border t-line grid grid-cols-2 gap-3`}>
              <div data-tour="inv-earned">
                <p className="text-[11px] text-text-muted">{tr('Llevas ganado')}</p>
                <p className={`font-bold ${summary.earnedToDate < 0 ? MONEY_TEXT.neg : MONEY_TEXT.save}`}>{summary.earnedToDate < 0 ? '−' : ''}<AnimatedNumber value={Math.abs(summary.earnedToDate)} format={fmt} /></p>
              </div>
              {hasCdt && (
                <div>
                  <p className="text-[11px] text-text-muted">{tr('Intereses de CDT al vencer')}</p>
                  <p className="font-bold text-emerald-500"><AnimatedNumber value={summary.netInterest} format={fmt} /></p>
                  <p className="text-[10px] text-text-muted">{tr('después de retención')}</p>
                </div>
              )}
            </div>
          )}
          {showHelp && (
            <p className={`mt-4 pt-4 border-t border-glass-border t-line text-xs text-text-secondary leading-relaxed`}>
              Es <b className="text-text-primary">{tr('ahorro, no gasto')}</b>: no cuenta en lo que puedes gastar en el mes. Si sacas la plata de una de tus cuentas, la descuento de esa cuenta.
              <br />· <b className="text-text-primary">{tr('CDT')}</b>: los intereses se pagan al vencer; "llevas ganado" reparte los del periodo según los días corridos.
              <br />· <b className="text-text-primary">{tr('Ahorro que paga intereses')}</b> (Nu, Lulo…): calculo los intereses día a día con la tasa E.A. Si no cuadra con la app, usa "Ajustar saldo".
              <br />· <b className="text-text-primary">{tr('Acciones, fondos y pensión')}</b>: su valor sube y baja; actualízalo con lo que dice la app y te muestro la ganancia o pérdida.
            </p>
          )}
        </section>

        {cdtMatches.length > 0 && (
          <section className={`${card} p-4 space-y-3 border border-amber-500/30`}>
            <div>
              <p className="text-sm font-bold text-text-primary">{tr('Estos gastos parecen la apertura de un CDT')}</p>
              <p className="text-xs text-text-muted mt-0.5">{tr('Pasar plata a un CDT no es un gasto: sigue siendo tuya. Si lo pasas al CDT, sale de la misma cuenta pero deja de sumar en lo que gastaste.')}</p>
            </div>
            {cdtMatches.map(m => (
              <div key={m.tx.id} className={`p-3 rounded-xl bg-glass border border-glass-border t-sq`}>
                <p className="text-xs text-text-secondary">
                  <b className="text-text-primary">{m.tx.description || m.tx.category}</b> · {fmt(m.tx.amount)}
                </p>
                <p className="text-[11px] text-text-muted">{tr('CDT {a} abierto el {b}', { a: m.inv.bank, b: formatDay(m.inv.startDate) })}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" disabled={!!movingCdt} onClick={() => moveToCdt(m)} className={`${ghost} !text-accent !border-accent/40`}>
                    {movingCdt === m.tx.id ? tr('Guardando...') : tr('Pasarlo al CDT')}
                  </button>
                  <button type="button" onClick={() => skipCdt(m.tx.id!)} className={ghost}>{tr('No es este CDT')}</button>
                </div>
              </div>
            ))}
          </section>
        )}

        {loading ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" /></div>
        ) : investments.length === 0 ? (
          <section className={`${card} p-6 text-center`}>
            <div className={`w-14 h-14 mx-auto mb-3 flex items-center justify-center bg-accent/10 rounded-2xl t-sq t-frame`}>
              <TrendingUp className="w-7 h-7 text-accent" />
            </div>
            <h2 className={`font-bold text-lg mb-1 text-text-primary t-title`}>{tr('¿Dónde crece tu plata?')}</h2>
            <p className="text-sm text-text-secondary mb-5">{tr('Un CDT, una Cajita de Nu, Lulo, Trii, un fondo o tu pensión voluntaria. Regístralo y te digo cuánto vas ganando.')}</p>
            <button onClick={() => setChoosingKind(true)} className={`inline-flex items-center gap-2 px-6 py-3 font-semibold active:scale-95 transition-all rounded-xl bg-accent t-on-accent t-sq t-tint t-edge t-acc t-up`}>
              <Plus className="w-5 h-5" /> {tr('Registrar la primera')}
            </button>
          </section>
        ) : (
          <>
            <div className="space-y-3">
              {summary.active.map(inv => {
                const k = kindOf(inv);
                const KIcon = KIND_ICON[k];
                const header = (sub: React.ReactNode, tag?: string) => (
                  <div className="flex items-start gap-3">
                    <div className={`shrink-0 w-11 h-11 flex items-center justify-center bg-glass border rounded-2xl border-glass-border t-sq t-line-30`}>
                      <BankLogo label={inv.bank} className="w-6 h-6 text-xl flex items-center justify-center" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className={`font-bold truncate text-text-primary t-hi t-up`}>{nameOf(inv)}</h3>
                        {tag && <span className={`shrink-0 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-accent/15 text-accent rounded-full t-sq`}>{tag}</span>}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5 flex items-center gap-1"><KIcon className="w-3 h-3 text-text-muted" />{sub}</p>
                    </div>
                    <button onClick={() => openEdit(inv)} aria-label={tr('Editar {a}', { a: nameOf(inv) })}
                            className={`shrink-0 p-2 -mr-1 -mt-1 text-text-muted hover:text-text-primary t-muted`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>
                );

                if (k !== 'cdt') {
                  const v = investmentValue(inv);
                  const pctGain = v.invested > 0 ? (v.earned / v.invested) * 100 : 0;
                  const loss = v.earned < 0;
                  return (
                    <article key={inv.id} data-tour="list-item" className={`${card} p-4`}>
                      {header(<>{k === 'fondo' && inv.assetType === 'acciones' ? 'Acciones' : KIND_INFO[k].short}{inv.note ? ` · ${inv.bank}` : ''}</>, k === 'ahorro' && inv.rateEA ? `${String(inv.rateEA).replace('.', ',')}% E.A.` : undefined)}
                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
                        <div>
                          <p className="text-text-muted">{k === 'ahorro' ? tr('Saldo hoy (aprox.)') : tr('Vale hoy')}</p>
                          <p className="font-bold text-base text-text-primary"><AnimatedNumber value={v.value} format={fmt} /></p>
                          {k !== 'ahorro' && inv.valueAt && <p className="text-[10px] text-text-muted">actualizado el {new Date(inv.valueAt).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short' })}</p>}
                        </div>
                        <div>
                          <p className="text-text-muted">{k === 'ahorro' ? tr('Intereses ganados') : loss ? tr('Pérdida') : tr('Ganancia')}</p>
                          <p className={`font-bold text-base flex items-center gap-1 ${loss ? MONEY_TEXT.neg : MONEY_TEXT.save}`}>
                            {loss ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
                            {loss ? '−' : '+'}{fmt(Math.abs(v.earned))}
                          </p>
                          {k !== 'ahorro' && v.invested > 0 && <p className={`text-[10px] ${loss ? MONEY_TEXT.neg : 'text-text-muted'}`}>{pctGain >= 0 ? '+' : ''}{pctGain.toFixed(1).replace('.', ',')}% sobre {fmt(v.invested)}</p>}
                          {k === 'ahorro' && <p className="text-[10px] text-text-muted">desde el {formatDay(inv.startDate)}</p>}
                          {k === 'ahorro' && !!v.pending && (
                            <p className="text-[10px] text-text-muted">{tr('+{a} por liquidar al {b}', { a: fmt(v.pending), b: inv.payEvery === 'mes' ? tr('cierre del mes') : tr('cierre del trimestre') })}</p>
                          )}
                        </div>
                      </div>
                      {k === 'fondo' && (inv.symbol || inv.units || inv.dividends || inv.yearReturn) && (
                        <p className="mt-2 text-[11px] text-text-secondary">
                          {[
                            inv.symbol && `${inv.symbol}`,
                            inv.units && `${String(inv.units).replace('.', ',')} ${inv.units === 1 ? 'acción' : 'acciones'}`,
                            inv.dividends && tr('dividendos recibidos {a}', { a: fmt(inv.dividends) }),
                            inv.yearReturn && `rentabilidad último año ${String(inv.yearReturn).replace('.', ',')}% (referencia)`,
                          ].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {k !== 'ahorro' && inv.valueAt && Date.now() - new Date(inv.valueAt).getTime() > 30 * 86400000 && (
                        <p className="mt-2 text-[11px] text-amber-500">{tr('Hace más de un mes no actualizas el valor: toca "Actualizar valor" con lo que dice la app.')}</p>
                      )}
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        <button onClick={() => { setMoving({ inv, mode: 'deposito' }); setMoveAmount(''); setMoveAccount(undefined); setMoveDate(dayKey(new Date())); setMoveCount('1'); }} className={ghost}><ArrowDownToLine className="w-3.5 h-3.5" /> {tr('Depositar')}</button>
                        <button onClick={() => { setMoving({ inv, mode: 'retiro' }); setMoveAmount(''); setMoveAccount(undefined); setMoveDate(dayKey(new Date())); setMoveCount('1'); }} className={ghost}><ArrowUpFromLine className="w-3.5 h-3.5" /> {tr('Retirar')}</button>
                        <button onClick={() => { setMoving({ inv, mode: 'ajuste' }); setMoveAmount(formatMoneyInput(v.value)); }} className={ghost}>
                          {k === 'ahorro' ? <><Scale className="w-3.5 h-3.5" /> {tr('Ajustar')}</> : <><RefreshCw className="w-3.5 h-3.5" /> {tr('Valor')}</>}
                        </button>
                      </div>
                      <InvestmentMovements inv={inv} accounts={accounts} fmt={fmt} />
                    </article>
                  );
                }

                const s = investmentStatus(inv);
                const pct = Math.round(s.progress * 100);
                const soon = s.daysLeft <= 3;
                return (
                  <article key={inv.id} data-tour="list-item" className={`${card} p-4`}>
                    {header(<><b className="text-text-primary"><AnimatedNumber value={inv.amount} format={fmt} /></b>&nbsp;· {tr('{n} días', { n: s.termDays })}</>, `${String(inv.rateEA).replace('.', ',')}% E.A.`)}
                    {inv.note && <p className="text-[11px] text-text-muted truncate mt-1">{inv.note}</p>}

                    <div className="mt-3 flex items-center gap-3">
                      <div className={`flex-1 h-2.5 overflow-hidden bg-glass border border-glass-border rounded-full t-sq`}
                           role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tr('Plazo corrido del CDT {a}', { a: inv.bank })}>
                        <div className={`h-full bg-gradient-to-r from-accent-dim to-accent transition-all duration-700 rounded-full t-sq`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-xs font-bold text-accent w-9 text-right">{pct}%</span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
                      <div>
                        <p className="text-text-muted">{tr('Llevas ganado')}</p>
                        <p className="font-semibold text-text-primary"><AnimatedNumber value={s.earnedToDate} format={fmt} /></p>
                      </div>
                      <div>
                        <p className="text-text-muted">{tr('Intereses del periodo')}{s.isEstimate ? tr(' (aprox.)') : ''}</p>
                        <p className="font-semibold text-text-primary"><AnimatedNumber value={s.interest} format={fmt} /></p>
                      </div>
                      <div>
                        <p className="text-text-muted">{tr('Recibirás al vencer')}</p>
                        <p className="font-semibold text-emerald-500"><AnimatedNumber value={s.netAtMaturity} format={fmt} /></p>
                        <p className="text-[10px] text-text-muted">{tr('menos {a} de retención', { a: fmt(s.withholding) })}</p>
                      </div>
                      <div>
                        <p className="text-text-muted">{tr('Vence')}</p>
                        <p className={`font-semibold ${soon ? 'text-amber-500' : 'text-text-primary'}`}>{formatDay(inv.maturityDate)}</p>
                        <p className={`text-[10px] ${soon ? 'text-amber-500' : 'text-text-muted'}`}>{whenText(s.daysLeft)}{inv.autoRenew ? tr(' · se renueva solo') : ''}</p>
                      </div>
                    </div>

                    {s.matured ? (
                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <button onClick={() => setRenewing(inv)}
                                className={`flex items-center justify-center gap-2 py-2.5 text-sm font-semibold transition-all active:scale-[0.98] rounded-xl bg-accent/15 text-accent hover:bg-accent/25 t-sq t-tint t-edge t-up t-xs`}>
                          <RefreshCw className="w-4 h-4" /> {tr('Lo renové')}
                        </button>
                        <button onClick={() => setClosing(inv)}
                                className={`flex items-center justify-center gap-2 py-2.5 text-sm font-semibold transition-all active:scale-[0.98] rounded-xl bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 t-sq t-em t-up t-xs`}>
                          <CheckCircle2 className="w-4 h-4" /> {tr('Me lo pagaron')}
                        </button>
                      </div>
                    ) : soon ? (
                      <p className="mt-3 flex items-start gap-1.5 text-[12px] text-amber-500">
                        <CalendarClock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>{tr('Antes de que se renueve, compara la tasa con otros bancos.')}</span>
                      </p>
                    ) : null}
                    <InvestmentMovements inv={inv} accounts={accounts} fmt={fmt} />
                  </article>
                );
              })}
            </div>

            {closed.length > 0 && (
              <section>
                <h2 className={`text-xs font-bold uppercase tracking-wider mb-2 text-text-muted t-muted`}>{tr('Terminados')}</h2>
                <div className="space-y-2">
                  {closed.map(inv => {
                    const last = inv.history?.[inv.history.length - 1];
                    return (
                      <button key={inv.id} onClick={() => openEdit(inv)} className={`${card} w-full p-3.5 flex items-center gap-3 text-left`}>
                        <TrendingUp className="w-5 h-5 text-emerald-500 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className={`font-semibold truncate text-text-primary t-hi t-up`}>{nameOf(inv)} · {fmt(inv.amount)}</p>
                          <p className="text-xs text-text-muted">{inv.maturityDate ? `Venció el ${formatDay(inv.maturityDate)}` : tr('Cerrado')}{last ? ` · ganó ${fmt(last.interest)}` : ''}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <p className="text-[11px] text-text-muted text-center px-4">
              {tr('Esta plata no cuenta como gasto ni en lo que puedes gastar en el mes. No guardes números de producto ni de cuenta.')}
            </p>
          </>
        )}
      </main>
      <BottomNav />

      {/* ¿Qué vas a registrar? */}
      {choosingKind && (
        <InvestmentKindSheet onClose={() => setChoosingKind(false)} onPick={(k) => { setChoosingKind(false); setEditing(null); setNewKind(k); }} />
      )}

      {(newKind === 'cdt' || (editing && kindOf(editing) === 'cdt') || renewing) && (
        <InvestmentFormModal
          investment={renewing ? null : editing}
          renewFrom={renewing}
          currency={currency}
          onClose={() => { setNewKind(null); setEditing(null); setRenewing(null); }}
          onDelete={(inv) => { setEditing(null); setDeleting(inv); }}
        />
      )}
      {((newKind && newKind !== 'cdt') || (editing && kindOf(editing) !== 'cdt')) && (
        <SavingsFormModal
          kind={(editing ? kindOf(editing) : newKind) as Exclude<InvestmentKind, 'cdt'>}
          investment={editing}
          onClose={() => { setNewKind(null); setEditing(null); }}
          onDelete={(inv) => { setEditing(null); setDeleting(inv); }}
        />
      )}

      {closing && (
        <Sheet variant="dialog" backdrop="theme" onClose={() => setClosing(null)} z={100}>
            <h2 className="ui-title mb-2">CDT {closing.bank} pagado</h2>
            <p className="text-sm text-text-secondary mb-5">
              ¿Registro los {fmt(investmentStatus(closing).netInterest)} de intereses como un ingreso? El capital ({fmt(closing.amount)}) era tuyo, así que no lo cuento como ingreso.
            </p>
            {hasAccounts && (
              <div className="mb-4">
                <AccountPicker accounts={accounts} value={closeAccount} onChange={setCloseAccount}
                               label={tr('¿A qué cuenta llegó la plata?')} noneLabel="A ninguna de mis cuentas" />
              </div>
            )}
            <div className="space-y-2">
              <button onClick={() => closeInvestment(closing, true)} disabled={hasAccounts && closeAccount === undefined} className={`w-full py-3 font-bold disabled:opacity-50 rounded-xl bg-accent text-white t-cta`}>
                {tr('Sí, registrar intereses')}
              </button>
              <button onClick={() => closeInvestment(closing, false)} disabled={hasAccounts && closeAccount === undefined} className={`w-full py-3 text-sm font-semibold border disabled:opacity-50 rounded-xl border-glass-border text-text-secondary t-sq t-line-30 t-acc`}>
                {tr('Solo marcarlo como terminado')}
              </button>
              <button onClick={() => setClosing(null)} className="w-full py-2 text-xs text-text-muted">{tr('Cancelar')}</button>
            </div>
        </Sheet>
      )}

      {moving && (
        <Sheet variant="dialog" backdrop="theme" onClose={() => setMoving(null)} z={100} className="space-y-4">
            <h2 className="ui-title">
              {moving.mode === 'deposito' ? tr('Depositar en') : moving.mode === 'retiro' ? tr('Retirar de') : kindOf(moving.inv) === 'ahorro' ? tr('Ajustar saldo de') : tr('Actualizar valor de')} {nameOf(moving.inv)}
            </h2>
            <div>
              <label htmlFor="mv-amount" className="text-xs text-text-muted mb-1.5 block">
                {moving.mode === 'ajuste' ? (kindOf(moving.inv) === 'ahorro' ? tr('¿Cuánto dice la app que tienes hoy?') : tr('¿Cuánto vale hoy según la app?')) : tr('¿Cuánto?')}
              </label>
              <CalcAmountInput id="mv-amount" placeholder={`${sym} 0`} value={moveAmount} label={tr('¿Cuánto?')}
                     onType={(raw) => setMoveAmount(formatMoneyInput(raw))} onValue={(n) => setMoveAmount(n ? formatMoneyInput(n) : '')} toNum={parseMoneyInput}
                     className={`w-full bg-glass border px-4 py-3 font-bold text-text-primary focus:outline-none border-glass-border rounded-xl focus:border-accent t-sq t-line-30`} />
              {moving.mode === 'ajuste' && kindOf(moving.inv) === 'ahorro' && (
                <p className="text-[11px] text-text-muted mt-1.5">{tr('Desde hoy calculo los intereses a partir de ese saldo.')}</p>
              )}
            </div>
            {moving.mode !== 'ajuste' && (() => {
              // Ahorro: los intereses se cuentan desde el saldo inicial, así que no se puede depositar antes de esa fecha
              const minDay = kindOf(moving.inv) === 'ahorro' ? moving.inv.startDate : undefined;
              const today = dayKey(new Date());
              const dates = moving.mode === 'deposito' ? monthlyDates(moveDate, Number(moveCount) || 1) : [];
              const amt = parseMoneyInput(moveAmount);
              return (
                <div className={moving.mode === 'deposito' ? 'grid grid-cols-[1fr_auto] gap-3' : ''}>
                  <div>
                    <label htmlFor="mv-date" className="text-xs text-text-muted mb-1.5 block">{moving.mode === 'deposito' ? tr('Fecha (o de la primera cuota)') : tr('Fecha')}</label>
                    <DateInput id="mv-date" value={moveDate} min={minDay} max={today}
                               onChange={(e) => e.target.value && setMoveDate(e.target.value)}
                               className={`w-full bg-glass border px-4 py-3 text-text-primary focus:outline-none border-glass-border rounded-xl focus:border-accent t-sq t-line-30`} />
                  </div>
                  {moving.mode === 'deposito' && (
                    <div className="w-24">
                      <label htmlFor="mv-count" className="text-xs text-text-muted mb-1.5 block">{tr('Cuotas')}</label>
                      <input id="mv-count" type="text" inputMode="numeric" autoComplete="off" value={moveCount}
                             onChange={(e) => setMoveCount(e.target.value.replace(/\D/g, '').slice(0, 3))}
                             className={`w-full bg-glass border px-4 py-3 text-center font-bold text-text-primary focus:outline-none border-glass-border rounded-xl focus:border-accent t-sq t-line-30`} />
                    </div>
                  )}
                  {moving.mode === 'deposito' && dates.length > 1 && (
                    <p className="col-span-2 text-[11px] text-text-muted -mt-1 leading-snug">
                      {tr('{n} depósitos de {a}, uno cada mes del {b} al {c}: {d} en total.', {
                        n: dates.length, a: fmt(amt), b: formatDay(dayKey(dates[0])), c: formatDay(dayKey(dates[dates.length - 1])), d: fmt(amt * dates.length),
                      })}
                    </p>
                  )}
                  {moving.mode === 'deposito' && Number(moveCount) > 1 && dates.length < Number(moveCount) && (
                    <p className="col-span-2 text-[11px] text-amber-300/90 -mt-1 leading-snug">{tr('Solo hasta hoy: las cuotas futuras las agregas cuando las pagues.')}</p>
                  )}
                </div>
              );
            })()}
            {moving.mode !== 'ajuste' && (
              <AccountPicker accounts={accounts} value={moveAccount} onChange={setMoveAccount}
                             label={moving.mode === 'deposito' ? tr('¿De qué cuenta sale?') : tr('¿A qué cuenta llega?')}
                             noneLabel={moving.mode === 'deposito' ? tr('No descontar') : tr('A ninguna')}
                             hint={moving.mode === 'deposito' ? tr('Lo descuento de la cuenta y de lo que puedes gastar este mes (es ahorro, no gasto).') : tr('La plata vuelve a esa cuenta; no cuenta como ingreso.')} />
            )}
            <div className="space-y-2">
              <button onClick={saveMove} disabled={parseMoneyInput(moveAmount) <= 0 || moveSaving || (moving.mode !== 'ajuste' && hasAccounts && moveAccount === undefined)}
                      className={`w-full py-3 font-bold disabled:opacity-50 rounded-xl bg-accent text-white t-cta`}>
                {moveSaving ? tr('Guardando...') : tr('Guardar')}
              </button>
              <button onClick={() => setMoving(null)} className="w-full py-2 text-xs text-text-muted">{tr('Cancelar')}</button>
            </div>
        </Sheet>
      )}

      <ConfirmDialog
        isOpen={!!deleting}
        title={tr('Eliminar')}
        message={deleting ? tr('¿Eliminar {a}? No se borra ningún gasto ni ingreso.', { a: nameOf(deleting) }) : ''}
        confirmText="Eliminar"
        onConfirm={async () => { if (deleting?.id) await deleteInvestment(deleting.id); setDeleting(null); setEditing(null); }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
