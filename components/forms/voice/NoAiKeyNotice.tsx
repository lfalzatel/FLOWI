'use client';
import { useState } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import { AiConnectGuide } from '@/components/settings/AiConnectGuide';
import { tr } from '@/lib/i18n';

// Sin IA no se leen recibos: aviso grande con el botón para conectarla y el tutorial paso a paso
export function NoAiKeyNotice({ onConnect }: { onConnect: () => void }) {
  const [showAiGuide, setShowAiGuide] = useState(false);
  return (
    // Sin IA no se leen recibos: aviso grande con el botón para conectarla ahí mismo
    <div className={`w-full max-w-xs mt-2 mb-1 p-4 text-left normal-case border-2 border-accent bg-accent/10 shadow-[0_0_24px_-6px_var(--accent)] rounded-2xl t-sq`}>
      <div className="flex items-center gap-2 mb-1.5">
        <Sparkles className="w-5 h-5 text-accent shrink-0 animate-pulse" />
        <p className="text-sm font-bold text-text-primary">{tr('Activa la IA para leer recibos')}</p>
      </div>
      <p className="text-xs text-text-secondary mb-3">
        {tr('FLOWI lee el monto, el comercio, la fecha y los productos de tus recibos y comprobantes. Es gratis y tu clave queda solo en este celular.')}
      </p>
      <button
        type="button"
        onClick={onConnect}
        className={`w-full py-3 text-sm font-bold bg-accent text-black flex items-center justify-center gap-2 hover:opacity-90 rounded-xl t-sq t-up t-mono`}
      >
        <Sparkles className="w-4 h-4" /> {tr('Conectar IA gratis')}
      </button>
      <button type="button" onClick={() => setShowAiGuide(true)}
              className={`w-full mt-2 py-2.5 text-xs font-bold border border-accent/50 text-accent flex items-center justify-center gap-1.5 hover:bg-accent/10 rounded-xl t-sq t-up t-mono`}>
        <Compass className="w-4 h-4" /> {tr('Tutorial: cómo conectarla paso a paso')}
      </button>
      <p className="text-[10px] text-text-muted mt-2 text-center">{tr('Después vuelve a tomar o compartir la foto.')}</p>
      {showAiGuide && <AiConnectGuide onClose={() => setShowAiGuide(false)} />}
    </div>
  );
}
