'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Paperclip, X, Share2 } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { compressReceiptPhoto, getReceiptPhoto } from '@/lib/receiptPhoto';

// Lo que el formulario sabe de la foto de la factura
export interface PhotoDraft {
  id: string | null;     // foto ya guardada (fl_receipt_photos) o null si es nueva
  image: string | null;  // data URL para mostrarla (la nueva, o la guardada cuando ya se cargó)
  changed: boolean;      // hay una foto nueva por guardar
}

// "📎 Adjuntar foto de la factura": se escoge de la cámara o la galería, se ve en pequeño,
// se abre en grande (y se puede compartir) y se puede cambiar o quitar.
export function ReceiptPhotoField({ photo, setPhoto }: {
  photo: PhotoDraft | null;
  setPhoto: (p: PhotoDraft | null) => void;
}) {
  const { t } = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);
  const [missing, setMissing] = useState(false);

  // Al editar un gasto con foto, se trae la foto para mostrarla
  useEffect(() => {
    if (!photo?.id || photo.image) return;
    let alive = true;
    setMissing(false);
    getReceiptPhoto(photo.id).then(img => {
      if (!alive) return;
      if (img) setPhoto({ ...photo, image: img }); else setMissing(true);
    }).catch(() => alive && setMissing(true));
    return () => { alive = false; };
  }, [photo?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const image = await compressReceiptPhoto(file);
      setPhoto({ id: photo?.id ?? null, image, changed: true });
    } catch {
      setError(t('No se pudo leer la foto. Prueba con otra.'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const share = async () => {
    if (!photo?.image) return;
    try {
      const blob = await (await fetch(photo.image)).blob();
      const file = new File([blob], 'factura.jpg', { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch { /* se canceló o no se puede compartir */ }
    const a = document.createElement('a');
    a.href = photo.image; a.download = 'factura.jpg';
    document.body.appendChild(a); a.click(); a.remove();
  };

  const input = (
    <input ref={inputRef} type="file" accept="image/*" className="hidden" data-tour="exp-photo-input"
           onChange={(e) => pick(e.target.files?.[0])} />
  );

  if (!photo) {
    return (
      <>
        {input}
        <button type="button" data-tour="exp-photo" onClick={() => inputRef.current?.click()} disabled={busy}
                className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-accent t-mono">
          <Paperclip className="w-4 h-4" /> {busy ? t('Preparando la foto…') : t('Adjuntar foto de la factura (opcional)')}
        </button>
        {error && <p className="text-[11px] text-red-400 mt-1">{error}</p>}
      </>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-3" data-tour="exp-photo-box">
      {input}
      {photo.image ? (
        <button type="button" onClick={() => setZoom(true)} aria-label={t('Ver la foto de la factura')}
                className="w-14 h-14 rounded-lg overflow-hidden border t-line-30 shrink-0">
          <img src={photo.image} alt={t('Foto de la factura')} className="w-full h-full object-cover" />
        </button>
      ) : (
        <div className="w-14 h-14 rounded-lg border t-line-30 shrink-0 flex items-center justify-center text-[10px] t-sub text-center px-1">
          {missing ? t('Ya no está') : '…'}
        </div>
      )}
      <div className="flex flex-col gap-1 text-xs">
        <span className="font-semibold text-text-primary">📎 {t('Foto de la factura')}</span>
        <div className="flex gap-3">
          <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="text-accent hover:underline">
            {busy ? t('Preparando la foto…') : t('Cambiar')}
          </button>
          <button type="button" onClick={() => setPhoto(null)} className="t-sub hover:underline">{t('Quitar')}</button>
        </div>
        {error && <p className="text-[11px] text-red-400">{error}</p>}
      </div>

      {zoom && photo.image && createPortal(
        <div className="fixed inset-0 z-[200] bg-black/90 flex flex-col" onClick={() => setZoom(false)}>
          <div className="flex justify-end gap-2 p-3" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={share} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 text-white text-sm">
              <Share2 className="w-4 h-4" /> {t('Compartir')}
            </button>
            <button type="button" onClick={() => setZoom(false)} aria-label={t('Cerrar')} className="p-2 rounded-xl bg-white/10 text-white">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center p-3 overflow-auto">
            <img src={photo.image} alt={t('Foto de la factura')} className="max-w-full max-h-full object-contain" />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
