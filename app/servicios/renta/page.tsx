'use client';
import { tr, useT } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Crown, Info, Lock } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { formatCurrency } from '@/lib/format';
import { usePlan } from '@/lib/plans';
import { TaxPrepSection } from '@/components/tax/TaxPrepSection';
import { CalcValue } from '@/components/tax/TaxAmount';
import { applyOverrides } from '@/lib/taxPrep';
import { updateUserProfile } from '@/lib/firestore';
import { deleteField } from 'firebase/firestore';
import { TAX_LABELS, TAX_ORDER, taxYear, TOPE_INGRESOS_UVT, TOPE_PATRIMONIO_UVT } from '@/lib/taxSummary';

// Así va tu declaración de renta (Colombia). Gratis: si te toca declarar (topes de ingresos y consumos).
// Premium: el detalle por cédula y los gastos que pueden servir como beneficio tributario.
export default function RentaPage() {
  const { theme } = useTheme();
  const isTech = theme === 'cyberpunk' || theme === 'kiloCode';
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const { transactions, loadingTransactions } = useData();
  const { premium } = usePlan();
  const { lang } = useT();
  const fmt = (n: number) => formatCurrency(n, 'COP');
  const now = new Date().getFullYear();
  // De enero a agosto se declara el año anterior: se muestra ese primero
  const [year, setYear] = useState(new Date().getMonth() <= 7 ? now - 1 : now);
  useEffect(() => { if (!authLoading && !user) router.push('/login'); }, [authLoading, user, router]);
  const yRaw = useMemo(() => taxYear(transactions, year), [transactions, year]);
  // Valores que la persona corrigió a mano (lápiz): se guardan en users.taxPrep[año].overrides
  const ov: Record<string, number> = (((profile as any)?.taxPrep || {})[year] || {}).overrides || {};
  const y = useMemo(() => applyOverrides(yRaw, ov), [yRaw, JSON.stringify(ov)]); // eslint-disable-line react-hooks/exhaustive-deps
  const setOverride = (key: string, n: number | null) => {
    if (!user) return;
    updateUserProfile(user.uid, { taxPrep: { [year]: { overrides: { [key]: n === null ? deleteField() : n } } } }).catch(e => console.error('Declaración:', e));
  };
  const calcInput = `w-full bg-glass border border-glass-border px-3 py-2 text-sm text-text-primary text-right focus:outline-none focus:border-accent ${isTech ? 'rounded-none' : 'rounded-xl'}`;
  const card = isTech ? 'bg-glass border border-accent/25 rounded-none' : 'glass-card rounded-3xl';

  const Bar = ({ label, value, tope }: { label: string; value: number; tope: number }) => {
    const pct = Math.min(100, Math.round((value / tope) * 100));
    const over = value >= tope;
    return (
      <div className="space-y-1">
        <div className="flex justify-between text-xs"><span className="text-text-secondary">{label}</span><span className={over ? 'text-amber-400 font-semibold' : 'text-text-muted'}>{fmt(value)} / {fmt(tope)}</span></div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className={`h-full rounded-full ${over ? 'bg-amber-400' : 'bg-accent'}`} style={{ width: `${pct}%` }} /></div>
      </div>
    );
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 max-w-2xl mx-auto w-full p-4 pb-32 space-y-5 animate-fade-in-up ${isTech ? 'font-mono' : ''}`}>
        <div className="flex items-center gap-3">
          <Link href="/servicios" aria-label={tr('Volver a Servicios')} className={`p-2 -ml-2 bg-glass border ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className={`text-2xl font-bold leading-tight ${isTech ? 'text-accent uppercase tracking-wider' : 'font-syne text-text-primary'}`}>{tr('Declaración de renta')}</h1>
            <p className="text-xs text-text-muted">{tr('Así va tu año según lo que registras en FLOWI')}</p>
          </div>
        </div>

        {lang !== 'es' ? (
          <div className={`${card} p-5 text-sm text-text-secondary`}>{tr('Por ahora este resumen es solo para Colombia (DIAN).')}</div>
        ) : loadingTransactions ? (
          <div className="flex justify-center py-12"><div className="w-8 h-8 rounded-full border-2 border-accent border-t-transparent animate-spin" /></div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {[now - 1, now].map(v => (
                <button key={v} type="button" onClick={() => setYear(v)}
                        className={`py-2 text-sm font-semibold border ${isTech ? 'rounded-none' : 'rounded-xl'} ${year === v ? 'border-accent bg-accent/10 text-accent' : 'border-glass-border text-text-secondary'}`}>
                  {tr('Año {a}', { a: v })}{v === now ? ` · ${tr('en curso')}` : ''}
                </button>
              ))}
            </div>

            {/* ¿Te toca declarar? (gratis) */}
            <section className={`${card} p-5 space-y-4`}>
              <div>
                <p className={`text-lg font-bold ${y.mustFile ? 'text-amber-400' : 'text-accent'} ${isTech ? '' : 'font-syne'}`}>
                  {y.mustFile ? tr('Según lo registrado, te toca declarar') : tr('Por ahora no llegas a los topes')}
                </p>
                <p className="text-xs text-text-muted">
                  {tr('Año gravable {a} · UVT {b}. Se declara entre agosto y octubre de {c}.', { a: year, b: fmt(y.uvt), c: year + 1 })}
                </p>
              </div>
              <Bar label={tr('Ingresos brutos (tope {a} UVT)', { a: TOPE_INGRESOS_UVT })} value={y.incomeGross} tope={y.topeIngresos} />
              <Bar label={tr('Compras y consumos (tope {a} UVT)', { a: TOPE_INGRESOS_UVT })} value={y.spending} tope={y.topeConsumos} />
              <p className="text-[11px] text-text-muted leading-snug flex gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                {tr('También te toca si tu patrimonio (casa, carro, ahorros) pasó de {a} ({b} UVT) el 31 de diciembre, o si tus consignaciones o compras con tarjeta de crédito pasaron de {c}. FLOWI no lo calcula.', { a: fmt(y.topePatrimonio), b: TOPE_PATRIMONIO_UVT, c: fmt(y.topeIngresos) })}
              </p>
            </section>

            {/* Detalle por cédula (Premium) */}
            <section className={`${card} p-5 space-y-3 relative overflow-hidden`}>
              <p className="text-sm font-bold text-text-primary">{tr('Tus ingresos como los pide la DIAN')}</p>
              <div className={premium ? '' : 'blur-sm select-none pointer-events-none'} aria-hidden={!premium}>
                {TAX_ORDER.map(k => (
                  <div key={k} className="border-b border-glass-border/50 last:border-0">
                    <CalcValue label={tr(TAX_LABELS[k])} value={y.byKind[k]} auto={yRaw.byKind[k]} edited={ov[`tax:${k}`] !== undefined}
                               onSave={n => setOverride(`tax:${k}`, n)} onReset={() => setOverride(`tax:${k}`, null)}
                               isTech={isTech} input={calcInput} emphasis={k !== 'no_renta'} />
                  </div>
                ))}
                <p className="text-sm font-bold text-text-primary pt-3">{tr('Gastos que te pueden servir')}</p>
                {y.helpful.map((h, i) => (
                  <div key={h.label} className="border-b border-glass-border/50 last:border-0">
                    <CalcValue label={tr(h.label)} note={tr(h.note)} value={h.amount} auto={yRaw.helpful[i].amount} edited={ov[`help:${h.label}`] !== undefined}
                               onSave={n => setOverride(`help:${h.label}`, n)} onReset={() => setOverride(`help:${h.label}`, null)}
                               isTech={isTech} input={calcInput} />
                  </div>
                ))}
              </div>
              {!premium && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 p-4 text-center">
                  <Lock className="w-6 h-6 text-amber-400" />
                  <p className="text-sm font-semibold text-text-primary">{tr('El detalle por cédula es Premium')}</p>
                  <button type="button" onClick={() => router.push('/planes')} className={`px-4 py-2 text-sm font-semibold bg-accent text-black flex items-center gap-1.5 ${isTech ? 'rounded-none' : 'rounded-xl'}`}>
                    <Crown className="w-4 h-4" /> {tr('Ver Premium')}
                  </button>
                </div>
              )}
            </section>

            <TaxPrepSection y={y} premium={premium} isTech={isTech} card={card} overrides={ov} setOverride={setOverride} />

            <p className="text-[11px] text-text-muted text-center leading-snug">
              {tr('Es una guía con lo que registraste en FLOWI: no reemplaza a un contador ni a la DIAN. Los ingresos se clasifican por su categoría; las categorías propias cuentan como rentas no laborales.')}
            </p>
          </>
        )}
      </main>
      <BottomNav />
    </div>
  );
}
