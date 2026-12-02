'use client';
import { useEffect, useState } from 'react';
import { Crown, Loader2 } from 'lucide-react';
import { tr, currentLocale } from '@/lib/i18n';
import { useAuth } from '@/hooks/useAuth';
import { buyWithPlay, getPlayPrices, getPlayService, ownedPlayPlan, playChangeKind, PLAY_PRODUCTS, syncPlayPurchases, type PlayOwned, type PlayPrice } from '@/lib/playBilling';
import { usePlan } from '@/lib/plans';
import { celebratePremiumPayment, quietPremiumRenewal } from '@/components/plans/PremiumCelebration';

// Planes de Premium dentro de la app de Play Store: se pagan con Google Play (suscripción que se
// renueva sola y se cancela desde Play Store). Si la app instalada es anterior a la 1.0.2 (sin el
// puente de cobros), se pide actualizarla.
export function PlayPlans({ isTech, light, premium, onNeedAccount }: {
  isTech: boolean; light: boolean; premium: boolean; onNeedAccount: () => void;
}) {
  const { user } = useAuth();
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [prices, setPrices] = useState<PlayPrice[]>([]);
  const [selected, setSelected] = useState('flowi_premium');
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Suscripción de FLOWI que ya tiene este celular en Google Play (para no cobrar dos veces)
  const [owned, setOwned] = useState<PlayOwned | null>(null);
  const [service, setService] = useState<Awaited<ReturnType<typeof getPlayService>>>(null);
  const { until } = usePlan();

  useEffect(() => {
    let alive = true;
    (async () => {
      const svc = await getPlayService();
      if (!svc) { if (alive) setState('unavailable'); return; }
      try {
        const p = await getPlayPrices(svc, currentLocale());
        if (!alive) return;
        setService(svc);
        setPrices(p);
        setState(p.length ? 'ready' : 'unavailable');
        svc.listPurchases().then(list => { if (alive) setOwned(ownedPlayPlan(list)); }).catch(() => {});
        if (user && !user.isAnonymous) { quietPremiumRenewal(); syncPlayPurchases(svc).catch(() => {}); }
      } catch (e) {
        console.warn('Precios de Google Play:', e);
        if (alive) setState('unavailable');
      }
    })();
    return () => { alive = false; };
  }, [user]);

  const buy = async () => {
    if (!user || user.isAnonymous) { onNeedAccount(); return; }
    const kind = playChangeKind(owned?.itemId, selected);
    if (kind === 'same' || kind === 'downgrade') return; // el botón ya lo explica
    setPaying(true);
    setMessage(null);
    try {
      const r = await buyWithPlay(selected, user.uid, kind === 'upgrade' ? owned : null);
      if (r) {
        celebratePremiumPayment(r.premiumUntil ? new Date(r.premiumUntil) : undefined, PLAY_PRODUCTS.find(p => p.productId === selected)?.plan);
        setMessage({ ok: true, text: kind === 'upgrade' ? tr('¡Listo! Pasaste al plan anual.') : tr('¡Listo! Ya tienes FLOWI Premium.') });
        service?.listPurchases().then(list => setOwned(ownedPlayPlan(list))).catch(() => {});
        // Sube a la tarjeta con el plan y lo desbloqueado
        setTimeout(() => document.getElementById('plan-actual')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 600);
      }
    } catch (e) {
      console.error('Pago Google Play:', e);
      setMessage({ ok: false, text: tr('No se pudo completar el pago con Google Play. Si se hizo el cobro, Premium se activa solo en unos minutos.') });
    } finally {
      setPaying(false);
    }
  };

  const rounded = isTech ? 'rounded-none' : 'rounded-2xl';
  if (state === 'loading') {
    return <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-accent" /></div>;
  }
  if (state === 'unavailable') {
    return (
      <p data-tour="plans-play" className={`text-xs text-center text-text-secondary leading-relaxed p-3 border border-glass-border ${rounded}`}>
        {tr('Para adquirir Premium aquí, actualiza FLOWI desde Play Store. Si ya lo tienes, sigue activo en todos tus dispositivos.')}
      </p>
    );
  }

  const current = prices.find(p => p.productId === selected) ?? prices[0];
  const label = (id: string) => (PLAY_PRODUCTS.find(p => p.productId === id)?.plan === 'anual' ? tr('Anual') : tr('Mensual'));
  const kind = playChangeKind(owned?.itemId, current.productId);
  const untilText = until ? until.toLocaleDateString(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const buttonText = kind === 'same' ? tr('Ya tienes este plan')
    : kind === 'downgrade' ? tr('Disponible al terminar tu plan anual')
    : kind === 'upgrade' ? `${tr('Cambiar a anual')} · ${current.price}`
    : `${premium ? tr('Cambiar plan') : tr('Suscribirme')} · ${current.price}`;
  return (
    <>
      {premium && owned?.itemId !== 'flowi_premium' && <p className="text-xs font-semibold text-text-secondary text-center">{tr('¿Quieres cambiar de plan?')}</p>}
      <div className="grid grid-cols-2 gap-2" data-tour="plans-options">
        {PLAY_PRODUCTS.map(prod => {
          const price = prices.find(p => p.productId === prod.productId);
          if (!price) return null;
          const on = prod.productId === current.productId;
          return (
            <button key={prod.productId} type="button" onClick={() => setSelected(prod.productId)}
                    className={`relative p-3 text-center border transition-all active:scale-[0.97] ${rounded} ${on ? 'border-accent bg-accent/10' : 'border-glass-border bg-glass'}`}>
              {owned?.itemId === prod.productId
                ? <span className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-bold uppercase px-2 py-0.5 bg-emerald-400 text-black ${isTech ? 'rounded-none' : 'rounded-full'}`}>{tr('Tu plan')}</span>
                : prod.plan === 'anual' && <span className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-bold uppercase px-2 py-0.5 bg-amber-400 text-black ${isTech ? 'rounded-none' : 'rounded-full'}`}>{tr('Recomendado')}</span>}
              <p className="text-[11px] font-semibold text-text-secondary">{label(prod.productId)}</p>
              <p className={`text-base font-bold ${on ? 'text-accent' : 'text-text-primary'}`}>{price.price}</p>
              <p className="text-[10px] text-text-muted">{prod.plan === 'anual' ? tr('por año') : tr('por mes')}</p>
            </button>
          );
        })}
      </div>
      <button type="button" data-tour="plans-pay" onClick={buy} disabled={paying || kind === 'same' || kind === 'downgrade'}
              className={`w-full py-3.5 font-bold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 ${isTech ? 'rounded-none bg-accent/20 border border-accent text-accent uppercase tracking-wider text-sm' : `rounded-2xl bg-accent ${light ? 'text-white' : 'text-black'}`}`}>
        {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
        {buttonText}
      </button>
      {kind === 'upgrade' && (
        <p className="text-[11px] text-text-secondary text-center leading-relaxed">
          {tr('Google reemplaza tu plan mensual por el anual y te abona los días que te quedan del mes. No pagas dos veces.')}
        </p>
      )}
      {kind === 'downgrade' && (
        <p className="text-[11px] text-text-secondary text-center leading-relaxed">
          {untilText
            ? tr('Tu plan anual ya está pagado y sigue hasta el {a}. Si prefieres el mensual, cancela la renovación en Play Store y cuando termine tu año te suscribes al mensual.', { a: untilText })
            : tr('Tu plan anual ya está pagado. Si prefieres el mensual, cancela la renovación en Play Store y cuando termine tu año te suscribes al mensual.')}
        </p>
      )}
      {message && <p className={`text-sm text-center ${message.ok ? 'text-accent' : 'text-red-400'}`}>{message.text}</p>}
      <p className="text-[11px] text-text-muted text-center leading-relaxed">
        {tr('Se cobra con tu cuenta de Google Play y se renueva sola cada mes o cada año. Puedes cancelarla cuando quieras en Play Store → Pagos y suscripciones.')}
      </p>
    </>
  );
}
