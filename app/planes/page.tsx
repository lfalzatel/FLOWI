'use client';
import { currentLocale, tr, lazyT, useT } from '@/lib/i18n';
import { usePlayStore } from '@/hooks/usePlayStore';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, Check, ChevronLeft, Crown, Landmark, Loader2, Minus, Receipt, Sparkles, Zap } from 'lucide-react';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { updateUserProfile } from '@/lib/firestore';
import { ManualPayModal } from '@/components/plans/ManualPayModal';
import { ManualPaymentsReview } from '@/components/plans/ManualPaymentsReview';
import { ManualPayment, watchMyManualPayments } from '@/lib/manualPay';
import { useTheme } from '@/components/ThemeProvider';
import { useAuth } from '@/hooks/useAuth';
import { LinkAccountModal } from '@/components/layout/GuestBanner';
import { Header } from '@/components/layout/Header';
import { BottomNav } from '@/components/layout/BottomNav';
import { FREE_LIMITS, INTL_PLANS, PLANS, PlanOption, usePlan } from '@/lib/plans';
import { PlayPlans } from '@/components/plans/PlayPlans';
import { openPaddleCheckout, paddleReady } from '@/lib/paddle';
import { confirmPayment, payPlan } from '@/lib/wompi';
import { formatCurrency } from '@/lib/format';
import { PageTourButton } from '@/components/tour/PageTourButton';

// Lo que trae Premium además de lo gratis (la tarjeta "Tienes FLOWI Premium")
const UNLOCKED = () => [
  tr('Inversiones y ahorros ilimitados'),
  tr('Metas de ahorro ilimitadas'),
  tr('Recibos con foto ilimitados'),
  tr('Mi negocio completo (todos los meses)'),
];

const ROWS: { label: string; free: string | boolean; premium: string | boolean }[] = lazyT(() => ([
  { label: tr('Gastos, ingresos y deudas'), free: tr('Ilimitados'), premium: tr('Ilimitados') },
  { label: tr('Registrar hablando'), free: true, premium: true },
  { label: tr('Recordatorios y notas'), free: tr('Ilimitados'), premium: tr('Ilimitados') },
  { label: tr('Cuentas (Bancolombia, Nequi…)'), free: tr('Ilimitadas'), premium: tr('Ilimitadas') },
  { label: tr('Inversiones y ahorros'), free: `${FREE_LIMITS.investments}`, premium: tr('Ilimitadas') },
  { label: tr('Metas de ahorro'), free: `${FREE_LIMITS.goals}`, premium: tr('Ilimitadas') },
  { label: tr('Recibos con foto'), free: tr('{a} al día', { a: FREE_LIMITS.receiptsPerDay }), premium: tr('Ilimitados') },
  { label: tr('Mi negocio (ventas y ganancia)'), free: tr('Mes actual'), premium: tr('Completo') },
  { label: tr('Sin publicidad'), free: true, premium: true },
]));

export default function PlanesPage() {
  const { theme } = useTheme();
  const isTech = theme === 'cyberpunk' || theme === 'kiloCode';
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const playStore = usePlayStore();
  const [manualOpen, setManualOpen] = useState(false);
  const [myManual, setMyManual] = useState<ManualPayment[]>([]);
  useEffect(() => (user ? watchMyManualPayments(user.uid, setMyManual) : undefined), [user]);
  const lastManual = myManual[0];
  const { premium, until } = usePlan();
  const planName = profile?.plan === 'anual' ? tr('Anual') : profile?.plan === 'mensual' ? tr('Mensual') : null;
  const [selected, setSelected] = useState<PlanOption['id']>('anual');
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [needLink, setNeedLink] = useState(false); // invitado: para pagar necesita su cuenta de Google
  // Fuera de Colombia se paga en euros o dólares con Paddle (si está configurado). Se propone según la
  // moneda del perfil y el idioma, y la persona puede cambiarlo.
  const { lang } = useT();
  const intlAvailable = paddleReady();
  const [intl, setIntl] = useState(false);
  useEffect(() => { if (intlAvailable && profile) setIntl((profile.currency && profile.currency !== 'COP') || lang !== 'es'); }, [intlAvailable, profile?.currency, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const [intlSelected, setIntlSelected] = useState<'mensual' | 'anual'>('anual');
  const intlPlan = INTL_PLANS.find(p => p.id === intlSelected)!;
  // Euros como en Europa (4,99 € / €4.99); dólares según el idioma (US$ 4,99 / $4.99)
  const money = (n: number, c: 'EUR' | 'USD') => new Intl.NumberFormat(c === 'EUR' ? (lang === 'en' ? 'en-IE' : lang === 'pt' ? 'pt-PT' : 'es-ES') : currentLocale(), { style: 'currency', currency: c }).format(n);
  const payIntl = async () => {
    if (user?.isAnonymous) { setNeedLink(true); return; }
    if (!user) return;
    setPaying(true);
    setMessage(null);
    try {
      await openPaddleCheckout({
        plan: intlSelected, uid: user.uid, email: user.email, lang: lang === 'en' ? 'en' : lang === 'pt' ? 'pt' : 'es',
        onDone: () => setMessage({ ok: true, text: tr('¡Pago recibido! Premium se activa en unos segundos.') }),
      });
    } catch (e) {
      console.error('Pago Paddle:', e);
      setMessage({ ok: false, text: tr('No se pudo abrir el pago. Revisa tu conexión e intenta de nuevo.') });
    } finally {
      setPaying(false);
    }
  };

  useEffect(() => { if (!authLoading && !user) router.push('/login'); }, [authLoading, user, router]);

  // Al volver de Wompi por redirección (?id=...) se espera la activación que hace el servidor
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id');
    if (id) {
      setMessage({ ok: true, text: tr('Estamos confirmando tu pago con Wompi…') });
      window.history.replaceState({}, '', '/planes');
      confirmPayment(id).then(s => setMessage(
        s === 'APPROVED' ? { ok: true, text: tr('¡Pago aprobado! Ya tienes FLOWI Premium.') }
        : s === 'PENDING' ? { ok: true, text: tr('Tu pago está en proceso. Premium se activa apenas Wompi lo apruebe.') }
        : s ? { ok: false, text: tr('El pago no se aprobó. No se te cobró nada.') }
        : { ok: true, text: tr('Estamos confirmando tu pago. Premium se activa solo apenas Wompi lo apruebe.') }));
    }
  }, []);

  const pay = async () => {
    if (user?.isAnonymous) { setNeedLink(true); return; }
    setPaying(true);
    setMessage(null);
    try {
      const r = await payPlan(selected, user?.email);
      if (!r) setMessage(null);
      else if (r.status === 'APPROVED') setMessage({ ok: true, text: tr('¡Pago aprobado! Premium se activa en unos segundos.') });
      else if (r.status === 'PENDING') setMessage({ ok: true, text: tr('Tu pago está en proceso. Premium se activa apenas Wompi lo apruebe.') });
      else setMessage({ ok: false, text: tr('El pago no se aprobó. No se te cobró nada; puedes intentar de nuevo.') });
    } catch (e: any) {
      console.error('Pago Wompi:', e);
      setMessage({ ok: false, text: tr('No se pudo abrir el pago. Revisa tu conexión e intenta de nuevo.') });
    } finally {
      setPaying(false);
    }
  };

  const card = isTech ? 'bg-glass border border-accent/25 rounded-none' : 'glass-card rounded-3xl';
  const cell = (v: string | boolean) => v === true
    ? <Check className="w-4 h-4 text-accent mx-auto" />
    : v === false ? <Minus className="w-4 h-4 text-text-muted mx-auto" /> : <span>{v}</span>;
  const plan = PLANS.find(p => p.id === selected)!;

  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 max-w-2xl mx-auto w-full p-4 pb-32 space-y-5 animate-fade-in-up ${isTech ? 'font-mono' : ''}`}>
        <div className="flex items-center gap-3">
          <button type="button" aria-label={tr('Volver')}
                  onClick={() => { if (window.history.length > 1) router.back(); else router.push('/'); }}
                  className={`p-2 -ml-2 bg-glass border ${isTech ? 'border-accent/30 rounded-none text-accent' : 'border-glass-border rounded-full text-text-primary'}`}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className={`text-2xl font-bold leading-tight ${isTech ? 'text-accent uppercase tracking-wider' : 'font-syne text-text-primary'}`}>{tr('Planes de FLOWI')}</h1>
          <PageTourButton id="planes" className="ml-auto" />
        </div>

        {premium && (
          <div id="plan-actual" data-tour="plans-status" className={`${card} p-4 border-accent/50 scroll-mt-24`}>
            <div className="flex items-center gap-3">
              <Crown className="w-6 h-6 text-amber-400 shrink-0" />
              <div>
                <p className="text-sm font-bold text-text-primary">
                  {planName ? tr('Tienes FLOWI Premium {a}', { a: planName }) : tr('Tienes FLOWI Premium')}
                </p>
                <p className="text-xs text-text-muted">
                  {until ? tr('Activo hasta el {a}. Puedes renovar antes y se suma a tu tiempo.', { a: until.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) }) : tr('Activo.')}
                </p>
              </div>
            </div>
            {/* Lo que tiene desbloqueado, para que se vea qué compró */}
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">{tr('Tienes desbloqueado')}</p>
            <ul className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1">
              {UNLOCKED().map(u => (
                <li key={u} className="flex items-center gap-1.5 text-xs text-text-primary">
                  <Check className="w-3.5 h-3.5 text-accent shrink-0" /> {u}
                </li>
              ))}
            </ul>
            {playStore && (
              <a href="https://play.google.com/store/account/subscriptions?package=com.flowi.gastos" target="_blank" rel="noopener noreferrer"
                 className="mt-3 inline-block text-xs font-semibold text-accent underline">
                {tr('Ver o cancelar tu suscripción en Play Store')}
              </a>
            )}
          </div>
        )}

        {/* Comparación */}
        <div data-tour="plans-compare" className={`${card} overflow-hidden`}>
          <div className="grid grid-cols-[1fr_80px_90px] text-[11px] font-bold uppercase tracking-wider px-4 py-3 border-b border-glass-border">
            <span className="text-text-muted">{tr('Incluye')}</span>
            <span className="text-center text-text-secondary">{tr('Gratis')}</span>
            <span className="text-center text-amber-400">{tr('Premium')}</span>
          </div>
          {ROWS.map(r => (
            <div key={r.label} className="grid grid-cols-[1fr_80px_90px] items-center text-xs px-4 py-2.5 border-b border-glass-border/50 last:border-0">
              <span className="text-text-primary">{r.label}</span>
              <span className="text-center text-text-secondary">{cell(r.free)}</span>
              <span className="text-center font-semibold text-accent">{cell(r.premium)}</span>
            </div>
          ))}
        </div>

        {playStore && (
          <PlayPlans isTech={isTech} light={theme === 'light' || theme === 'nova'} premium={premium} onNeedAccount={() => setNeedLink(true)} />
        )}

        {!playStore && intlAvailable && (
          <button type="button" data-tour="plans-intl" onClick={() => { setIntl(v => !v); setMessage(null); }} className="w-full text-xs text-accent font-semibold underline">
            {intl ? tr('¿Estás en Colombia? Paga en pesos') : tr('¿Estás fuera de Colombia? Paga en euros o dólares')}
          </button>
        )}

        {!playStore && intl && intlAvailable && (<>
        {/* Fuera de Colombia: Paddle */}
        <div className="grid grid-cols-2 gap-2" data-tour="plans-options">
          {INTL_PLANS.map(p => {
            const on = p.id === intlSelected;
            return (
              <button key={p.id} type="button" onClick={() => setIntlSelected(p.id)}
                      className={`relative p-3 text-center border transition-all active:scale-[0.97] ${isTech ? 'rounded-none' : 'rounded-2xl'} ${on ? 'border-accent bg-accent/10' : 'border-glass-border bg-glass'}`}>
                {p.best && <span className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-bold uppercase px-2 py-0.5 bg-amber-400 text-black ${isTech ? 'rounded-none' : 'rounded-full'}`}>{tr('4 meses gratis')}</span>}
                <p className="text-[11px] font-semibold text-text-secondary">{tr(p.label)}</p>
                <p className={`text-base font-bold ${on ? 'text-accent' : 'text-text-primary'}`}>{money(p.eur, 'EUR')}</p>
                <p className="text-[10px] text-text-muted">{money(p.usd, 'USD')}{p.months > 1 ? ` · ${tr('{a}/mes', { a: money(Math.round((p.eur / p.months) * 100) / 100, 'EUR') })}` : ` · ${tr('por mes')}`}</p>
              </button>
            );
          })}
        </div>
        <button type="button" data-tour="plans-pay" onClick={payIntl} disabled={paying}
                className={`w-full py-3.5 font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 ${isTech ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase tracking-wider text-sm' : `rounded-2xl bg-accent ${(theme === 'light' || theme === 'nova') ? 'text-white' : 'text-black'}`}`}>
          {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
          {premium ? tr('Renovar') : tr('Pagar')} {tr(intlPlan.label).toLowerCase()} · {money(intlPlan.eur, 'EUR')}
        </button>
        {message && (
          <p className={`text-sm text-center ${message.ok ? 'text-accent' : 'text-red-400'}`}>{message.text}</p>
        )}
        <p className="text-[11px] text-text-muted text-center leading-relaxed">
          {tr('Pagas una sola vez con tarjeta, PayPal, Apple Pay o Google Pay a través de Paddle, nuestro revendedor, que cobra en tu moneda e incluye los impuestos de tu país. No es un cobro automático: te avisamos para renovar.')}
          {' '}<Link href="/legal#terminos" className="underline hover:text-text-secondary">{tr('términos de uso')}</Link>
        </p>
        </>)}

        {!playStore && !(intl && intlAvailable) && (<>
        {/* Planes de pago */}
        <div className="grid grid-cols-3 gap-2" data-tour="plans-options">
          {PLANS.map(p => {
            const on = p.id === selected;
            return (
              <button key={p.id} type="button" onClick={() => setSelected(p.id)}
                      className={`relative p-3 text-center border transition-all active:scale-[0.97] ${isTech ? 'rounded-none' : 'rounded-2xl'} ${on ? 'border-accent bg-accent/10' : 'border-glass-border bg-glass'}`}>
                {p.best && <span className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-bold uppercase px-2 py-0.5 bg-amber-400 text-black ${isTech ? 'rounded-none' : 'rounded-full'}`}>{tr('Recomendado')}</span>}
                <p className="text-[11px] font-semibold text-text-secondary">{tr(p.label)}</p>
                <p className={`text-base font-bold ${on ? 'text-accent' : 'text-text-primary'}`}>{formatCurrency(p.price, 'COP')}</p>
                <p className="text-[10px] text-text-muted">{p.months > 1 ? tr('{a}/mes', { a: formatCurrency(Math.round(p.price / p.months), 'COP') }) : tr('por mes')}</p>
              </button>
            );
          })}
        </div>

        <button type="button" data-tour="plans-pay" onClick={pay} disabled={paying}
                className={`w-full py-3.5 font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 ${isTech ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase tracking-wider text-sm' : `rounded-2xl bg-accent ${(theme === 'light' || theme === 'nova') ? 'text-white' : 'text-black'}`}`}>
          {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
          {premium ? tr('Renovar') : tr('Pagar')} {tr(plan.label).toLowerCase()} · {formatCurrency(plan.price, 'COP')}
        </button>

        {/* Pagar por transferencia directa y enviar el comprobante */}
        <button type="button" data-tour="plans-transfer" onClick={() => (user?.isAnonymous ? setNeedLink(true) : setManualOpen(true))}
                className={`w-full py-3 text-sm font-semibold flex items-center justify-center gap-2 border border-glass-border text-text-primary hover:bg-white/5 ${isTech ? 'rounded-none uppercase text-xs tracking-wider' : 'rounded-2xl'}`}>
          <Receipt className="w-4 h-4 text-accent" /> {tr('Pagar por transferencia y enviar comprobante')}
        </button>
        {lastManual && (
          <p className={`text-xs text-center ${lastManual.status === 'APPROVED' ? 'text-emerald-400' : lastManual.status === 'REJECTED' ? 'text-red-400' : 'text-amber-400'}`}>
            {lastManual.status === 'PENDING' && tr('Tu comprobante ({a}) está en revisión. Te activamos Premium apenas lo confirmemos.', { a: formatCurrency(lastManual.amount, 'COP') })}
            {lastManual.status === 'APPROVED' && tr('¡Tu pago por transferencia fue aprobado! Premium ya está activo.')}
            {lastManual.status === 'REJECTED' && `${tr('No pudimos confirmar tu último comprobante.')}${lastManual.reviewNote ? ` ${lastManual.reviewNote}` : ''} ${tr('Escríbenos por WhatsApp si ya transferiste.')}`}
          </p>
        )}

        {isAdmin && <ManualPaymentsReview isTech={isTech} />}

        {message && (
          <p className={`text-sm text-center ${message.ok ? 'text-accent' : 'text-red-400'}`}>{message.text}</p>
        )}

        <p className="text-[11px] text-text-muted text-center leading-relaxed">
          {tr('Pagas una sola vez con Nequi, PSE, Bancolombia o tarjeta a través de Wompi. No es un cobro automático:')}
          {' '}{tr('cuando se acerque el fin de tu plan te avisamos para renovar. FLOWI no ve ni guarda los datos de tu pago.')}
          {' '}{tr('Al pagar aceptas los')} <Link href="/legal#terminos" className="underline hover:text-text-secondary">{tr('términos de uso')}</Link>.
        </p>
        </>)}
        <ProSoon isTech={isTech} card={card} />
      </main>
      <BottomNav />
      {manualOpen && <ManualPayModal plan={selected} onClose={() => setManualOpen(false)} />}
      {needLink && <LinkAccountModal reason="Para pagar Premium necesitas una cuenta: así no lo pierdes si cambias de celular." onClose={() => setNeedLink(false)} />}
    </div>
  );
}

// Plan Pro: todavía no existe. Muestra lo que traerá y guarda en el perfil quién quiere que le avisen
// (proWaitlist = fecha en milisegundos). El administrador ve cuántas personas lo pidieron.
function ProSoon({ isTech, card }: { isTech: boolean; card: string }) {
  const { user, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [joined, setJoined] = useState(false);
  const [saving, setSaving] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const already = joined || !!(profile as any)?.proWaitlist;
  useEffect(() => {
    if (!isAdmin) return;
    getCountFromServer(query(collection(db, 'users'), where('proWaitlist', '>', 0)))
      .then(r => setCount(r.data().count)).catch(() => setCount(null));
  }, [isAdmin, joined]);
  const join = async () => {
    if (!user || already) return;
    setSaving(true);
    try { await updateUserProfile(user.uid, { proWaitlist: Date.now() }); setJoined(true); }
    catch (e) { console.error('Lista Pro:', e); }
    finally { setSaving(false); }
  };
  const items = [
    { icon: Zap, text: tr('Tus gastos se registran solos al llegar la notificación del banco (Android)') },
    { icon: Landmark, text: tr('Conecta tus cuentas del banco y ve el saldo real') },
    { icon: Crown, text: tr('Todo lo de Premium') },
  ];
  return (
    <div data-tour="plans-pro" className={`${card} p-4 space-y-3 border-violet-400/40`}>
      <div className="flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-violet-400" />
        <p className="font-bold text-text-primary">FLOWI Pro</p>
        <span className={`ml-auto text-[10px] font-bold uppercase px-2 py-0.5 bg-violet-400/15 text-violet-300 ${isTech ? 'rounded-none' : 'rounded-full'}`}>{tr('Próximamente')}</span>
      </div>
      <ul className="space-y-2">
        {items.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-2 text-xs text-text-secondary">
            <Icon className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" /> <span>{text}</span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={join} disabled={already || saving}
              className={`w-full py-2.5 text-sm font-semibold flex items-center justify-center gap-2 border transition-all active:scale-[0.98] ${isTech ? 'rounded-none uppercase text-xs tracking-wider' : 'rounded-2xl'} ${already ? 'border-violet-400/30 text-violet-300 bg-violet-400/10' : 'border-violet-400/60 text-text-primary hover:bg-violet-400/10'}`}>
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : already ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4 text-violet-400" />}
        {already ? tr('Listo, te avisaremos cuando esté') : tr('Avísame cuando esté')}
      </button>
      {isAdmin && count !== null && (
        <p className="text-[11px] text-text-muted text-center">{tr('{a} personas pidieron que les avisen', { a: count })}</p>
      )}
    </div>
  );
}
