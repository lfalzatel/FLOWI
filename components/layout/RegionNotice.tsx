'use client';
import { tr, useT, inColombiaTz } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { updateUserProfile } from '@/lib/firestore';

const KEY = 'flowi-region-ok';

// Aviso de una sola vez: el celular dice "español de España" (o la cuenta quedó en euros) pero la hora es la de
// Colombia. Se pregunta si quiere pesos y español de Colombia; solo aparece a quien tiene ese desajuste.
export function RegionNotice() {
  const { lang, setLang } = useT();
  const { user, profile } = useAuth();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try { setHidden(localStorage.getItem(KEY) === '1'); } catch { setHidden(false); }
  }, []);

  if (hidden || !user || !profile || !inColombiaTz()) return null;
  if (lang !== 'es-ES' && profile.currency !== 'EUR') return null;

  const close = () => { try { localStorage.setItem(KEY, '1'); } catch { /* se vuelve a preguntar */ } setHidden(true); };
  const accept = () => {
    if (lang === 'es-ES') setLang('es');
    if (profile.currency !== 'COP') updateUserProfile(user.uid, { currency: 'COP' }).catch(() => { /* se puede cambiar en Configuración */ });
    close();
  };

  return (
    <div className="mx-4 mt-1 mb-2 px-3 py-2 flex items-center gap-2 border border-accent/40 bg-accent/10 text-text-primary text-xs rounded-xl t-sq t-mono">
      <MapPin className="w-4 h-4 shrink-0 text-accent" />
      <span className="flex-1 min-w-0 leading-snug">{tr('Tu celular está en español de España o en euros, pero parece que estás en Colombia. ¿Usar pesos (COP)?')}</span>
      <button type="button" onClick={accept} className="shrink-0 px-2.5 py-1 font-bold bg-accent text-black rounded-lg t-sq">{tr('Sí, pesos')}</button>
      <button type="button" onClick={close} className="shrink-0 px-2 py-1 text-text-secondary">{tr('Dejarlo así')}</button>
    </div>
  );
}
