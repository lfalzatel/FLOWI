'use client';
import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';

export interface InAppNotif {
  id: string;
  title: string;
  body?: string;
  reminderId?: string;
  href?: string;   // al tocar el aviso abre esta página (p. ej. el chat)
  chatId?: string; // mensaje de un amigo: sale como aviso emergente, pero en la campanita ya está la tarjeta del chat
  toastHidden?: boolean; // el aviso emergente ya se quitó, pero sigue en la campanita
  ts: number;
}

interface InAppContextType {
  notifications: InAppNotif[];
  push: (n: Omit<InAppNotif, 'id' | 'ts'>) => void;
  hideToast: (id: string) => void; // quita el aviso emergente (sigue en la campanita)
  dismiss: (id: string) => void;   // lo borra del todo (también de la campanita)
  clearAll: () => void;
}

const InAppContext = createContext<InAppContextType>({
  notifications: [],
  push: () => {},
  hideToast: () => {},
  dismiss: () => {},
  clearAll: () => {},
});

// Los avisos (menos los de chat, que ya tienen su tarjeta) se guardan en este celular para poder
// leerlos después en la campanita aunque se cierre la app. Se borran solos a los 30 días.
const STORE_KEY = 'flowi_inapp_notifs';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export function InAppNotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<InAppNotif[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const saved: InAppNotif[] = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      const fresh = saved.filter(n => n && n.id && Date.now() - n.ts < MAX_AGE).map(n => ({ ...n, toastHidden: true }));
      if (fresh.length) setNotifications(prev => [...prev, ...fresh.filter(f => !prev.some(p => p.id === f.id))].slice(0, 20));
    } catch { /* vacío */ }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(notifications.filter(n => !n.chatId))); } catch { /* sin almacenamiento */ }
  }, [notifications, loaded]);

  const push = useCallback((n: Omit<InAppNotif, 'id' | 'ts'>) => {
    // Generar un ID único simple
    const notifId = Math.random().toString(36).substring(2, 9);
    const notif: InAppNotif = { ...n, id: notifId, ts: Date.now() };
    setNotifications(prev => [notif, ...prev].slice(0, 20)); // máximo 20
  }, []);

  const hideToast = useCallback((id: string) => {
    // Los de chat no se quedan en la campanita (allá ya está la tarjeta del chat)
    setNotifications(prev => prev.flatMap(n => (n.id !== id ? [n] : n.chatId ? [] : [{ ...n, toastHidden: true }])));
  }, []);

  const dismiss = useCallback((id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const clearAll = useCallback(() => setNotifications([]), []);

  return (
    <InAppContext.Provider value={{ notifications, push, hideToast, dismiss, clearAll }}>
      {children}
    </InAppContext.Provider>
  );
}

export function useInAppNotifications() {
  return useContext(InAppContext);
}
