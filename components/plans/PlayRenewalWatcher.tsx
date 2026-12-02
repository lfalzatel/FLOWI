'use client';
import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getPlayService, syncPlayPurchases } from '@/lib/playBilling';
import { quietPremiumRenewal } from '@/components/plans/PremiumCelebration';

// Renovaciones de Google Play: la suscripción se cobra sola cada mes o cada año, pero Premium queda
// guardado hasta una fecha. Al abrir la app de Play, si Premium vence en menos de 3 días (o ya venció),
// se le pregunta a Google por las suscripciones de este celular y el servidor alarga la fecha.
// Preguntarle a Google es local (no gasta consultas); solo se llama al servidor si hay una suscripción.
const EVERY_MS = 6 * 3600 * 1000; // máximo cada 6 horas por celular

export function PlayRenewalWatcher() {
  const { user, profile } = useAuth();
  const raw = (profile as any)?.premiumUntil;
  const untilMs = raw ? (typeof raw.toDate === 'function' ? raw.toDate() : new Date(raw)).getTime() : 0;

  useEffect(() => {
    if (!user || user.isAnonymous || !profile) return;
    if (untilMs > Date.now() + 3 * 86400000) return; // todavía falta: no hace falta revisar
    const key = `flowi_play_sync_${user.uid}`;
    let last = 0;
    try { last = Number(localStorage.getItem(key) || 0); } catch { /* sin almacenamiento */ }
    if (Date.now() - last < EVERY_MS) return;
    (async () => {
      const service = await getPlayService();
      if (!service) return; // web, PWA o app sin el puente de cobros
      try { localStorage.setItem(key, String(Date.now())); } catch { /* sin almacenamiento */ }
      quietPremiumRenewal();
      await syncPlayPurchases(service);
    })().catch(err => console.warn('Renovación de Google Play:', err));
  }, [user, profile, untilMs]);

  return null;
}
