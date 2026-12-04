'use client';
import { tr, lazyT } from '@/lib/i18n';
import { BellRing, CheckCircle2, BellOff, Smartphone } from 'lucide-react';
import { AlertDialog } from '@/components/ui';

export type NotificationDialogKind = 'ask' | 'enabled' | 'blocked' | 'ios-install';

interface Props {
  kind: NotificationDialogKind;
  context?: string;       // por qué se pide ahora (p. ej. "Internet hogar")
  onConfirm: () => void;  // "Sí, avísame" / "Entendido"
  onCancel: () => void;   // "Ahora no" / cerrar
}

const COPY: Record<NotificationDialogKind, { badge: string; title: string; confirm: string; cancel?: string }> = lazyT(() => ({
  ask: { badge: tr('Avisos de pagos'), title: tr('¿Te avisamos de tus pagos?'), confirm: tr('Sí, avísame'), cancel: tr('Ahora no') },
  enabled: { badge: tr('Notificaciones activas'), title: tr('¡Listo! Te avisaremos a tiempo'), confirm: tr('Entendido') },
  blocked: { badge: tr('Notificaciones bloqueadas'), title: tr('Tu celular tiene bloqueados los avisos'), confirm: tr('Entendido') },
  'ios-install': { badge: tr('Primero instala FLOWI'), title: tr('En iPhone, instala FLOWI para recibir avisos'), confirm: tr('Entendido') },
}));

// La misma ventana de aviso del kit que usa ConfirmDialog, en el color del tema (ámbar si están bloqueadas)
export function NotificationDialog({ kind, context, onConfirm, onCancel }: Props) {
  const copy = COPY[kind];
  const Icon = kind === 'enabled' ? CheckCircle2 : kind === 'blocked' ? BellOff : kind === 'ios-install' ? Smartphone : BellRing;

  const message = (() => {
    if (kind === 'ask') {
      return (
        <>
          {context
            ? <>{tr('Te avisamos de')} <b>{context}</b> {tr('antes de que se te pase, aunque FLOWI esté cerrada.')}</>
            : <>{tr('Te avisamos de tus pagos y recordatorios antes de que se te pasen, aunque FLOWI esté cerrada.')}</>}
          {' '}Solo lo importante: un resumen a las 7 a. m. cuando hay algo que pagar.
        </>
      );
    }
    if (kind === 'enabled') {
      return <>{tr('Todos los días a las')} <b>{tr('7 a. m.')}</b> {tr('te contamos qué pagos tienes hoy y mañana, y tus recordatorios llegan a su hora. Puedes apagarlos cuando quieras tocando tu foto → Notificaciones.')}</>;
    }
    if (kind === 'blocked') {
      return (
        <>
          Para activarlos: toca el <b>{tr('candado')}</b> (o los tres puntos ⋮) junto a la dirección de FLOWI → <b>{tr('Configuración del sitio')}</b> → <b>{tr('Notificaciones')}</b> → <b>{tr('Permitir')}</b>.
          {' '}Si instalaste FLOWI como app: mantén presionado su ícono → <b>{tr('Información de la app')}</b> → <b>{tr('Notificaciones')}</b>.
        </>
      );
    }
    return <>{tr('Abre FLOWI en Safari, toca')} <b>{tr('Compartir')}</b> (el cuadro con la flecha) → <b>{tr('Agregar a pantalla de inicio')}</b>{tr('. Luego abre FLOWI desde ese ícono y activa los avisos.')}</>;
  })();

  return (
    <AlertDialog
      tone={kind === 'blocked' ? 'warning' : 'accent'}
      icon={Icon}
      iconClassName={kind === 'ask' ? 'animate-pulse' : ''}
      badge={copy.badge}
      title={copy.title}
      cancelLabel={copy.cancel}
      confirmLabel={copy.confirm}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {message}
    </AlertDialog>
  );
}
