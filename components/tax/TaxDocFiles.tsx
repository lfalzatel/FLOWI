'use client';
import { tr } from '@/lib/i18n';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Paperclip, Plus, Share2, Trash2, X } from 'lucide-react';
import { compressReceiptPhoto, deleteReceiptPhoto, getReceiptPhoto, newPhotoId, saveReceiptPhoto } from '@/lib/receiptPhoto';
import { pdfToImages } from '@/lib/pdfTable';

// "📎 Cargar" en cada documento de la renta: foto o PDF del certificado. Se guarda como las fotos de las
// facturas (fl_receipt_photos, solo la persona la puede leer); un PDF se guarda página por página.
export function TaxDocFiles({ userId, title, ids, onChange }: {
  userId: string | undefined;
  title: string;
  ids: string[];
  onChange: (ids: string[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState<File | null>(null); // PDF con clave
  const [pass, setPass] = useState('');
  const [open, setOpen] = useState(false);
  const [images, setImages] = useState<Record<string, string | null>>({});

  const store = async (blobs: Blob[]) => {
    if (!userId) return;
    const added: string[] = [];
    const shown: Record<string, string> = {};
    for (const b of blobs) {
      const image = await compressReceiptPhoto(b);
      const id = newPhotoId();
      await saveReceiptPhoto(userId, id, image);
      added.push(id); shown[id] = image;
    }
    setImages(m => ({ ...m, ...shown }));
    onChange([...ids, ...added]);
  };

  const readPdf = async (file: File, password?: string) => {
    const r = await pdfToImages(file, password);
    if (r.ok) {
      setPdf(null); setPass('');
      await store(r.images);
      if (r.pages > r.images.length) setError(tr('Se guardaron las primeras {a} páginas.', { a: r.images.length }));
      return;
    }
    if (r.reason === 'failed') throw new Error('pdf');
    setPdf(file);
    if (r.reason === 'wrong-password') setError(tr('Esa clave no abre el PDF. Revísala e inténtalo de nuevo.'));
  };

  const pick = async (file: File | undefined, password?: string) => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') await readPdf(file, password);
      else await store([file]);
    } catch (e) {
      console.error('Documento renta:', e);
      setError(tr('No se pudo cargar el archivo. Prueba con una foto.'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const openViewer = () => {
    setOpen(true);
    ids.filter(id => images[id] === undefined).forEach(id => {
      getReceiptPhoto(id).then(img => setImages(m => ({ ...m, [id]: img }))).catch(() => setImages(m => ({ ...m, [id]: null })));
    });
  };

  const remove = async (id: string) => {
    if (!confirm(tr('¿Borrar esta página del documento?'))) return;
    await deleteReceiptPhoto(id);
    const next = ids.filter(x => x !== id);
    onChange(next);
    if (!next.length) setOpen(false);
  };

  const share = async (img: string, i: number) => {
    const name = `${title.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 40).trim() || 'documento'}-${i + 1}.jpg`;
    try {
      const blob = await (await fetch(img)).blob();
      const file = new File([blob], name, { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch { /* se canceló o no se puede compartir */ }
    const a = document.createElement('a');
    a.href = img; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  };

  return (
    <div className="shrink-0 flex flex-col items-end">
      <input ref={inputRef} type="file" accept="image/*,application/pdf,.pdf" className="hidden" onChange={e => pick(e.target.files?.[0])} />
      <button type="button" disabled={busy || !userId}
              onClick={() => (ids.length ? openViewer() : inputRef.current?.click())}
              aria-label={ids.length ? tr('Ver los archivos de {a}', { a: title }) : tr('Cargar {a}', { a: title })}
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border rounded-lg t-sq ${ids.length ? 'border-accent/60 text-accent bg-accent/10' : 'border-glass-border text-text-secondary'}`}>
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Paperclip className="w-3.5 h-3.5" />}
        {busy ? tr('Cargando…') : ids.length ? ids.length : tr('Cargar')}
      </button>
      {pdf && (
        <form className="flex gap-1 mt-1" onSubmit={e => { e.preventDefault(); if (pass) pick(pdf, pass); }}>
          <input type="password" inputMode="numeric" autoComplete="off" value={pass} onChange={e => setPass(e.target.value)}
                 placeholder={tr('Clave del PDF')} className="w-24 bg-glass border border-glass-border px-2 py-1 text-[11px] text-text-primary rounded-lg t-sq" />
          <button type="submit" className="px-2 text-[11px] font-semibold bg-accent text-black rounded-lg t-sq">{tr('Abrir')}</button>
        </form>
      )}
      {error && <p className="text-[10px] text-red-400 max-w-[9rem] text-right mt-0.5">{error}</p>}

      {open && createPortal(
        <div className="fixed inset-0 z-[200] bg-black/90 flex flex-col" onClick={() => setOpen(false)}>
          <div className="flex items-center gap-2 p-3" onClick={e => e.stopPropagation()}>
            <p className="flex-1 min-w-0 text-sm font-semibold text-white truncate">{title}</p>
            <button type="button" onClick={() => inputRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 text-white text-sm">
              <Plus className="w-4 h-4" /> {tr('Agregar')}
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label={tr('Cerrar')} className="p-2 rounded-xl bg-white/10 text-white"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-auto p-3 space-y-4" onClick={e => e.stopPropagation()}>
            {ids.map((id, i) => (
              <div key={id} className="space-y-2">
                {images[id] ? <img src={images[id] as string} alt={`${title} ${i + 1}`} className="w-full max-w-xl mx-auto bg-white rounded-lg" />
                  : <div className="h-40 flex items-center justify-center text-white/60 text-sm">{images[id] === null ? tr('Ya no está') : <Loader2 className="w-6 h-6 animate-spin" />}</div>}
                <div className="flex justify-center gap-2">
                  {images[id] && (
                    <button type="button" onClick={() => share(images[id] as string, i)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs">
                      <Share2 className="w-3.5 h-3.5" /> {tr('Compartir')}
                    </button>
                  )}
                  <button type="button" onClick={() => remove(id)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-red-300 text-xs">
                    <Trash2 className="w-3.5 h-3.5" /> {tr('Borrar')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
