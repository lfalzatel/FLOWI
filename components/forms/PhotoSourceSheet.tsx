'use client';
import { Camera, Images } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { Sheet } from '@/components/ui';

export type PhotoSource = 'camera' | 'gallery';

/**
 * Abre el selector de fotos con la fuente elegida, usando el MISMO <input type="file"> (y su onChange).
 * En Android, un campo con `multiple` abre solo la galería (sin cámara); por eso la cámara va sin `multiple`
 * y con `capture`, y la galería con `multiple` (un recibo largo puede venir en varias fotos).
 * Hay que llamarlo dentro del toque de la persona, o el celular no lo abre.
 */
export function openPhotoPicker(input: HTMLInputElement | null, source: PhotoSource) {
  if (!input) return;
  if (source === 'camera') { input.removeAttribute('multiple'); input.setAttribute('capture', 'environment'); }
  else { input.setAttribute('multiple', ''); input.removeAttribute('capture'); }
  input.click();
}

/** Hoja pequeña: "Tomar foto" o "Elegir de la galería". */
export function PhotoSourceSheet({ open, onPick, onClose }: {
  open: boolean;
  onPick: (source: PhotoSource) => void;
  onClose: () => void;
  /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean;
}) {
  if (!open) return null;
  const btn = `w-full flex items-center gap-3 px-4 py-3.5 text-left font-semibold border transition-all active:scale-[0.98] ${
    'rounded-xl border-glass-border text-text-primary bg-white/5 hover:bg-white/10 t-sq t-line-40 t-acc'}`;
  return (
    <Sheet title={tr('Foto del recibo')} onClose={onClose} z={230} className="space-y-2">
        <button type="button" className={btn} onClick={() => onPick('camera')}>
          <Camera className="w-5 h-5 text-accent shrink-0" /> {tr('Tomar foto')}
        </button>
        <button type="button" className={btn} onClick={() => onPick('gallery')}>
          <Images className="w-5 h-5 text-accent shrink-0" />
          <span>{tr('Elegir de la galería')}<span className="block text-[11px] font-normal text-text-muted">{tr('Puedes escoger varias si el recibo es largo')}</span></span>
        </button>
        <button type="button" onClick={onClose} className="w-full py-2.5 text-sm font-semibold text-text-secondary">{tr('Cancelar')}</button>
    </Sheet>
  );
}
