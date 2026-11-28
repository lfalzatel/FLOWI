'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { BellRing, Loader2, PiggyBank } from 'lucide-react';
import { useInAppNotifications } from '@/hooks/useInAppNotifications';
import { smartAlertMessage } from '@/components/alerts/SmartAlertWatcher';
import type { SmartAlert } from '@/lib/smartAlerts';
import { formatCurrency, defaultCurrency } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';
import { testPush, PushTestResult } from '@/lib/push';
import { askForNotifications } from '@/lib/notifPrompt';

// Botón "Enviarme una notificación de prueba": dice en qué paso falla (permiso, celular o servidor)
export function NotificationTest({ isTechTheme }: { isTechTheme: boolean }) {
  const { user, profile } = useAuth();
  const { push: pushInApp } = useInAppNotifications();

  // Muestra ejemplos de las alertas de presupuesto (con números de muestra) para ver cómo se ven
  const showSmartAlertSamples = () => {
    const currency = profile?.currency || defaultCurrency();
    const k = currency === 'COP' ? 1000 : 1;
    const money = (n: number) => formatCurrency(n, currency);
    const samples: SmartAlert[] = [
      { key: 'ej1', kind: 'global', level: 80, spent: 1700 * k, limit: 2000 * k, pct: 85 },
      { key: 'ej2', kind: 'category', level: 100, label: 'Mercado', spent: 520 * k, limit: 450 * k, pct: 116 },
      { key: 'ej3', kind: 'unusual', level: null, label: 'Restaurantes', spent: 300 * k, limit: 100 * k, pct: 200 },
    ];
    samples.forEach((a, i) => setTimeout(() => {
      const { title, body } = smartAlertMessage(a, money);
      pushInApp({ title: `${tr('Ejemplo')}: ${title}`, body });
    }, i * 400));
  };
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PushTestResult | { step: 'error' } | null>(null);

  const run = async () => {
    if (!user) return;
    setBusy(true);
    setResult(null);
    try { setResult(await testPush(user.uid)); }
    catch (e) { console.error(e); setResult({ step: 'error' }); }
    finally { setBusy(false); }
  };

  let text: { ok: boolean; msg: string; tips?: string[] } | null = null;
  if (result?.step === 'permission') {
    text = result.state === 'denied'
      ? { ok: false, msg: tr('Este celular tiene bloqueadas las notificaciones de FLOWI.'), tips: [tr('Abre los ajustes del sitio o de la app FLOWI y permite las notificaciones.')] }
      : result.state === 'unsupported'
        ? { ok: false, msg: tr('Este navegador no muestra notificaciones. En iPhone, instala FLOWI en la pantalla de inicio.') }
        : { ok: false, msg: tr('Aún no has dado permiso de notificaciones. Actívalas arriba y vuelve a probar.') };
  } else if (result?.step === 'no-token') {
    text = { ok: false, msg: tr('No se pudo registrar este celular para recibir avisos con la app cerrada.'), tips: [tr('Revisa que "Notificación Push" esté encendida.'), tr('Abre FLOWI con internet y vuelve a probar.')] };
  } else if (result?.step === 'server') {
    const renewed = result.keyBefore === 'mismatch'
      ? [tr('Tu celular tenía una suscripción de avisos hecha con otra clave (por eso no te llegaban). Ya la renové.')] : [];
    if (!result.ok) {
      text = { ok: false, msg: tr('El servidor no pudo enviar el aviso ({a}).', { a: result.reason || '' }), tips: ['Cierra y abre FLOWI y vuelve a probar.'] };
    } else if (result.received) {
      text = {
        ok: true,
        msg: tr('¡Funciona! El aviso del servidor llegó a este celular. Deberías ver "Prueba de FLOWI ✓". Los recordatorios te llegarán aun con la app cerrada.'),
        tips: [...renewed, tr('Si no lo ves en la barra, revisa en los ajustes de Android que las notificaciones de FLOWI no estén silenciadas.')],
      };
    } else {
      text = {
        ok: false,
        msg: tr('Google aceptó el aviso, pero no llegó a este celular en 12 segundos.'),
        tips: [
          ...renewed,
          tr('Espera un minuto: a veces llega tarde. Si aparece "Prueba de FLOWI ✓", ya funciona.'),
          tr('Quita a FLOWI y a Chrome del ahorro de batería (Ajustes → Aplicaciones → Chrome → Batería → Sin restricciones) y desactiva el ahorro de datos.'),
          tr('Vuelve a tocar el botón: cada prueba renueva la suscripción de este celular.'),
        ],
      };
    }
  } else if (result?.step === 'error') {
    text = { ok: false, msg: tr('No se pudo hacer la prueba. Revisa tu conexión e intenta de nuevo.') };
  }

  return (
    <div className={`p-4 border-b space-y-3 ${isTechTheme ? 'border-accent/15' : 'border-glass-border'}`}>
      <button type="button" onClick={run} disabled={busy}
              className={`w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold border transition-colors disabled:opacity-60 ${isTechTheme ? 'rounded-none font-mono uppercase text-xs border-accent text-accent hover:bg-accent/10' : 'rounded-xl border-[var(--yellow)]/40 text-text-primary hover:bg-[var(--yellow)]/10'}`}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4 text-[var(--yellow)]" />}
        {tr('Enviarme una notificación de prueba')}
      </button>
      <button type="button" onClick={showSmartAlertSamples}
              className={`w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold border transition-colors ${isTechTheme ? 'rounded-none font-mono uppercase text-xs border-accent text-accent hover:bg-accent/10' : 'rounded-xl border-glass-border text-text-primary hover:bg-white/5'}`}>
        <PiggyBank className="w-4 h-4 text-accent" />
        {tr('Ver ejemplos de alertas de presupuesto')}
      </button>
      {text && (
        <div className={`rounded-xl p-3 text-xs space-y-1.5 ${text.ok ? 'bg-emerald-500/10 border border-emerald-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
          <p className={text.ok ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>{text.msg}</p>
          {text.tips?.map(t => <p key={t} className="text-text-secondary">• {t}</p>)}
          {result?.step === 'server' && result.details && (
            <p className="text-[10px] text-text-muted font-mono break-words pt-1 border-t border-white/10">Detalles: {result.details}</p>
          )}
          {result?.step === 'permission' && result.state !== 'unsupported' && (
            <button type="button" onClick={() => askForNotifications({ force: true })} className="text-accent underline">{tr('Cómo activarlas')}</button>
          )}
        </div>
      )}
    </div>
  );
}
