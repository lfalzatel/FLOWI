'use client';
import { useRef, useState } from 'react';
import { Mic, Camera } from 'lucide-react';
import { getAiKey } from '@/lib/aiAssist';
import { receiptsUsed, showLimit, usePlan } from '@/lib/plans';
import { useAuth } from '@/hooks/useAuth';
import { PhotoSourceSheet, openPhotoPicker } from '@/components/forms/PhotoSourceSheet';
import { useT } from '@/lib/i18n';

// Primera fila del formulario: Gasto/Ingreso y, al lado, los atajos de voz y foto
// (recibo, comprobante de Nequi o del banco); ambos cierran el formulario y abren el asistente
export function TypeAndShortcuts({ type, editing, shortcuts, onSwitch, onClose }: {
  type: 'gasto' | 'ingreso';
  editing: boolean;    // al editar no se cambia el tipo
  shortcuts: boolean;  // mostrar Voz y Foto
  onSwitch: (t: 'gasto' | 'ingreso') => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const { profile } = useAuth();
  const { canAdd } = usePlan();
  const shotRef = useRef<HTMLInputElement>(null);
  const [photoAsk, setPhotoAsk] = useState(false); // ¿cámara o galería?

  return (
    <div className="flex gap-2 items-stretch">
      <div className={`flex-1 flex p-1 bg-glass border border-glass-border rounded-xl t-sq`}>
        {(['gasto', 'ingreso'] as const).map(option => (
          <button
            key={option}
            type="button"
            onClick={() => onSwitch(option)}
            className={`flex-1 py-1.5 text-sm font-bold tracking-wide transition-all rounded-lg t-sq t-up ${type === option ? 'bg-accent text-white shadow-md t-ink t-edge' : 'text-text-secondary t-acc'} ${editing ? 'opacity-50 cursor-not-allowed' : ''}`}
            disabled={editing}
          >
            {option === 'gasto' ? t('Gasto') : t('Ingreso')}
          </button>
        ))}
      </div>
      {shortcuts && (
        <>
          <button type="button" aria-label={t('Dictar')} title={t('Dictar')} data-tour="exp-voice"
                  onClick={() => { onClose(); window.dispatchEvent(new CustomEvent('flowi-open-voice')); }}
                  className={`w-12 shrink-0 flex flex-col items-center justify-center gap-0.5 border transition-colors rounded-xl border-accent/30 text-accent bg-accent/5 hover:bg-accent/10 t-sq t-line-40`}>
            <Mic className="w-4 h-4" /><span className="text-[9px] font-semibold normal-case leading-none">{t('Voz')}</span>
          </button>
          <button type="button" aria-label={t('Foto o pantallazo')} title={t('Foto o pantallazo')} data-tour="exp-photo"
                  onClick={() => {
                    if (!canAdd('receipts', receiptsUsed(profile))) { onClose(); showLimit('receipts'); return; }
                    // El selector se abre dentro del mismo toque, para que el celular lo permita
                    if (getAiKey()) setPhotoAsk(true);
                    else { onClose(); window.dispatchEvent(new CustomEvent('flowi-open-voice', { detail: { file: 'no-key' } })); }
                  }}
                  className={`w-12 shrink-0 flex flex-col items-center justify-center gap-0.5 border transition-colors rounded-xl border-accent/30 text-accent bg-accent/5 hover:bg-accent/10 t-sq t-line-40`}>
            <Camera className="w-4 h-4" /><span className="text-[9px] font-semibold normal-case leading-none">{t('Foto')}</span>
          </button>
          <PhotoSourceSheet open={photoAsk} onClose={() => setPhotoAsk(false)}
                            onPick={(src) => { setPhotoAsk(false); openPhotoPicker(shotRef.current, src); }} />
          <input ref={shotRef} type="file" accept="image/*" multiple className="hidden"
                 onChange={async (e) => {
                   const fs = Array.from(e.target.files || []).slice(0, 4);
                   if (!fs.length) return;
                   const copies: File[] = [];
                   for (const f of fs) {
                     try { copies.push(new File([await f.arrayBuffer()], f.name || 'recibo.jpg', { type: f.type || 'image/jpeg' })); } catch { copies.push(f); /* se usa la original */ }
                   }
                   e.target.value = '';
                   onClose();
                   window.dispatchEvent(new CustomEvent('flowi-open-voice', { detail: { file: copies.length > 1 ? copies : copies[0] } }));
                 }} />
        </>
      )}
    </div>
  );
}
