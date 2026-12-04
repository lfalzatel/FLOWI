'use client';
import { useEffect, useState } from 'react';
import { Bell, ChevronRight, ChevronDown, ChevronUp, Smartphone, MessageSquare, Music } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useThemeKind } from '@/components/ui';
import { tr, trTech } from '@/lib/i18n';
import { removePushToken, syncPushToken } from '@/lib/push';
import { requestNotificationPermission } from '@/lib/notifications';
import { askForNotifications, CHANGED_EVENT, notificationsState } from '@/lib/notifPrompt';
import { NotificationTest } from '@/components/settings/NotificationTest';
import { ManageSoundModal } from '@/components/forms/ManageSoundModal';
import { getSoundName } from '@/components/settings/soundNames';

// Configuración → Notificaciones: activar todo, push, dentro de la app, prueba y tono de alerta
export function NotificationsSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { user } = useAuth();
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos «ACTIVAR_NOTIFICACIONES»…
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [notificationSound, setNotificationSound] = useState('notification.mp3');
  const [toneOpen, setToneOpen] = useState(false);

  useEffect(() => {
    setNotificationsEnabled(notificationsState() === 'enabled');
    setPushEnabled(localStorage.getItem('push_enabled') !== 'false');
    setInAppEnabled(localStorage.getItem('in_app_enabled') !== 'false');
    setNotificationSound(localStorage.getItem('notification_sound') || 'notification.mp3');
  }, []);

  // General: igual que en el menú de perfil (pide el permiso si hace falta y registra o quita este celular)
  const toggleNotifications = async () => {
    if (!notificationsEnabled) {
      const state = notificationsState();
      if (state === 'blocked' || state === 'ios-needs-install' || state === 'unsupported') { askForNotifications({ force: true }); return; }
      const granted = await requestNotificationPermission();
      if (!granted) { askForNotifications({ force: true }); return; }
      localStorage.setItem('notifications_enabled', 'true');
      setNotificationsEnabled(true);
      if (user) syncPushToken(user.uid);
    } else {
      localStorage.setItem('notifications_enabled', 'false');
      setNotificationsEnabled(false);
      if (user) removePushToken(user.uid);
    }
    window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { enabled: !notificationsEnabled } }));
  };

  // Push: si se apaga, este celular deja de recibir notificaciones (con la app abierta o cerrada)
  const togglePush = () => {
    const newState = !pushEnabled;
    setPushEnabled(newState);
    localStorage.setItem('push_enabled', String(newState));
    if (!user) return;
    if (newState) syncPushToken(user.uid);
    else removePushToken(user.uid);
  };

  const toggleInApp = () => {
    const newState = !inAppEnabled;
    setInAppEnabled(newState);
    localStorage.setItem('in_app_enabled', String(newState));
  };

  return (
    <>
        {/* 1.5 Notificaciones (Simplificada) */}
        <section className="space-y-3" data-tour="cfg-notificaciones">
          <button 
            onClick={onToggle}
            className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
          >
            <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Notificaciones')}</h2>
            {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
          </button>

          {open && (
            <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
            {/* Activar Notificaciones (Master) */}
            <div data-tour="set-noti-on" className={`w-full flex items-center justify-between p-4 border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <Bell className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('ACTIVAR_NOTIFICACIONES', 'Activar Notificaciones') : tr('Activar Notificaciones')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('TODOS_LOS_AVISOS_EN_ESTE_CELULAR', 'Todos los avisos en este celular') : tr('Todos los avisos en este celular')}</p>
                </div>
              </div>
              <button 
                onClick={toggleNotifications}
                className={`w-12 h-6 rounded-full transition-colors relative ${notificationsEnabled ? 'bg-[var(--yellow)] t-accbg' : 'bg-gray-600 t-off'}`}
              >
                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${notificationsEnabled ? 'translate-x-6 bg-white' : 'translate-x-0 bg-gray-300'}`} />
              </button>
            </div>

            {/* Notificación Push */}
            <div data-tour="set-noti-push" className={`w-full flex items-center justify-between p-4 border-b t-line-15 ${!notificationsEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <Smartphone className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('NOTIFICACION_PUSH', 'Notificación Push') : tr('Notificación Push')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('EN_LA_BARRA_AUN_CON_LA_APP_CERRADA', 'En la barra del celular, aun con FLOWI cerrada') : tr('En la barra del celular, aun con FLOWI cerrada')}</p>
                </div>
              </div>
              <button 
                onClick={togglePush}
                disabled={!notificationsEnabled}
                className={`w-12 h-6 rounded-full transition-colors relative ${pushEnabled ? 'bg-[var(--yellow)] t-accbg' : 'bg-gray-600 t-off'}`}
              >
                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${pushEnabled ? 'translate-x-6 bg-white' : 'translate-x-0 bg-gray-300'}`} />
              </button>
            </div>

            {/* Notificación In-App */}
            <div data-tour="set-noti-inapp" className={`w-full flex items-center justify-between p-4 border-b t-line-15 ${!notificationsEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <MessageSquare className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('NOTIFICACION_IN_APP', 'Notificación In-App') : tr('Notificación In-App')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('MENSAJE_Y_CAMPANA_CON_LA_APP_ABIERTA', 'Mensaje y campana con FLOWI abierta') : tr('Mensaje y campana con FLOWI abierta')}</p>
                </div>
              </div>
              <button 
                onClick={toggleInApp}
                disabled={!notificationsEnabled}
                className={`w-12 h-6 rounded-full transition-colors relative ${inAppEnabled ? 'bg-[var(--yellow)] t-accbg' : 'bg-gray-600 t-off'}`}
              >
                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full transition-transform ${inAppEnabled ? 'translate-x-6 bg-white' : 'translate-x-0 bg-gray-300'}`} />
              </button>
            </div>

            <NotificationTest />

            {/* Tono de Alerta de Notificación (Abre Modal) */}
            <button data-tour="set-noti-tono" 
              onClick={() => setToneOpen(true)}
              disabled={!notificationsEnabled}
              className={`w-full flex items-center justify-between p-4 transition-colors ${!notificationsEnabled ? 'opacity-50 pointer-events-none' : 'hover:bg-glass'}`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
                  <Music className="w-4 h-4 text-[var(--yellow)]" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('TONO_DE_ALERTA', 'Tono de Alerta') : tr('Tono de Alerta')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{getSoundName(notificationSound)}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>
            </div>
          )}
        </section>
      {toneOpen && (
        <ManageSoundModal actionType="notification" currentValue={notificationSound} onClose={() => setToneOpen(false)}
          onSelect={(val) => { setNotificationSound(val); localStorage.setItem('notification_sound', val); }} />
      )}
    </>
  );
}
