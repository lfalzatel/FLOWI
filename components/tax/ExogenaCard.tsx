'use client';
import { tr } from '@/lib/i18n';
import { useRef, useState } from 'react';
import { Check, ChevronDown, FileSearch, Loader2, Upload, X } from 'lucide-react';
import { formatCurrency } from '@/lib/format';
import { readPdfTable } from '@/lib/pdfTable';
import { EXO_DOC_TITLES, exoDocId, exogenaDocs, type ExoItem } from '@/lib/taxExogena';

// "Tus documentos según la DIAN": la persona sube su reporte de información exógena (PDF o Excel que
// descarga en MUISCA) y FLOWI arma la lista de certificados que debe pedir a cada entidad.
// El archivo se lee en el celular y no se guarda; solo se guarda la lista (entidad, documento y valor).
export function ExogenaCard({ year, items, docs, onItems, toggleDoc, fileButton }: {
  year: number;
  items: ExoItem[] | undefined;
  docs: string[];
  onItems: (items: ExoItem[] | null) => void;
  toggleDoc: (id: string) => void;
  fileButton: (id: string, title: string) => React.ReactNode; // 📎 cargar el certificado
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null); // PDF con clave esperando la clave
  const [pass, setPass] = useState('');
  const [showGuide, setShowGuide] = useState(!items?.length);
  const fmt = (n: number) => formatCurrency(n, 'COP');

  const applyTable = (table: unknown[][]) => {
    const found = exogenaDocs(table);
    if (!found.length) { setError(tr('No encontré entidades en ese archivo. Revisa que sea el reporte de información exógena de la DIAN.')); return; }
    setError(''); setPdfFile(null); setPass(''); setShowGuide(false);
    onItems(found);
  };

  const readPdf = async (file: File, password?: string) => {
    setReading(true); setError('');
    try {
      const r = await readPdfTable(file, password);
      if (r.ok) return applyTable(r.table);
      if (r.reason === 'password' || r.reason === 'wrong-password') {
        setPdfFile(file);
        if (r.reason === 'wrong-password') setError(tr('Esa clave no abre el PDF. Revísala e inténtalo de nuevo.'));
        return;
      }
      setError(tr('No pude leer ese PDF. Prueba descargándolo en Excel desde la DIAN.'));
    } finally { setReading(false); }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return readPdf(file);
    setReading(true); setError('');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { raw: true, codepage: 65001 });
      const rows: unknown[][] = [];
      for (const name of wb.SheetNames) rows.push(...XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: null }));
      applyTable(rows);
    } catch (e) {
      console.error('Exógena:', e);
      setError(tr('No pude abrir el archivo. Sube el PDF o el Excel que descargaste de la DIAN.'));
    } finally { setReading(false); }
  };

  const box = 'rounded-xl t-sq';
  const done = (items || []).filter(it => docs.includes(exoDocId(it))).length;

  return (
    <div className={`border ${box} border-accent/40 bg-accent/5 p-3 space-y-2.5`}>
      <div className="flex items-center gap-2">
        <FileSearch className="w-4 h-4 text-accent" />
        <p className="text-xs font-bold text-text-primary flex-1">{tr('Tus documentos según la DIAN')}</p>
        {!!items?.length && <span className="text-[11px] text-text-muted">{done}/{items.length}</span>}
      </div>

      {!items?.length && (
        <p className="text-[11px] text-text-secondary leading-snug">
          {tr('Sube tu reporte de información exógena y FLOWI te dice qué certificado pedirle a cada banco, empleador o fondo que te reportó en {a}.', { a: year })}
        </p>
      )}

      <button type="button" onClick={() => setShowGuide(s => !s)} className="flex items-center gap-1 text-[11px] font-semibold text-accent">
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showGuide ? 'rotate-180' : ''}`} /> {tr('¿Cómo descargo el reporte?')}
      </button>
      {showGuide && (
        <ol className="list-decimal pl-5 space-y-1 text-[11px] text-text-secondary leading-snug">
          <li>{tr('Entra a dian.gov.co e inicia sesión con tu cédula y tu contraseña (Usuario registrado).')}</li>
          <li>{tr('En el menú busca “Consulta información exógena” o “Reporte de información de terceros”.')}</li>
          <li>{tr('Elige el año {a} y descarga el reporte en PDF o Excel.', { a: year })}</li>
          <li>{tr('Súbelo aquí. Se lee en tu celular: el archivo no se guarda ni se envía a nadie.')}</li>
        </ol>
      )}

      {pdfFile && (
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (pass) readPdf(pdfFile, pass); }}>
          <input type="password" inputMode="numeric" autoComplete="off" value={pass} onChange={e => setPass(e.target.value)}
                 placeholder={tr('Clave del PDF (suele ser tu cédula)')}
                 className={`flex-1 min-w-0 bg-glass border border-glass-border px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent ${box}`} />
          <button type="submit" className={`px-3 text-sm font-semibold bg-accent text-black ${box}`}>{tr('Abrir')}</button>
        </form>
      )}
      {error && <p className="text-[11px] text-red-400">{error}</p>}

      {!!items?.length && (
        <ul className="space-y-1.5">
          {items.map(it => {
            const id = exoDocId(it);
            const on = docs.includes(id);
            const t = EXO_DOC_TITLES[it.doc];
            return (
              <li key={id} className="flex items-start gap-2">
                <button type="button" onClick={() => toggleDoc(id)} className="flex-1 min-w-0 flex items-start gap-2.5 text-left py-1">
                  <span className={`mt-0.5 w-5 h-5 shrink-0 flex items-center justify-center border rounded-md t-sq ${on ? 'bg-accent border-accent text-black' : 'border-glass-border'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-xs ${on ? 'text-text-muted line-through' : 'text-text-primary'}`}>{tr(t.title)}</span>
                    <span className="block text-[11px] font-semibold text-text-secondary truncate">{it.entity}</span>
                    <span className="block text-[10px] text-text-muted">{tr(t.ask)} · {tr('Reportó {a}', { a: fmt(it.value) })}</span>
                  </span>
                </button>
                {fileButton(id, `${tr(t.title)} – ${it.entity}`)}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex gap-2">
        <button type="button" disabled={reading} onClick={() => fileRef.current?.click()}
                className={`flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 ${items?.length ? 'border border-glass-border text-text-secondary' : 'bg-accent text-black'} ${box}`}>
          {reading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {reading ? tr('Leyendo…') : items?.length ? tr('Subir otro reporte') : tr('Subir reporte de exógena (PDF o Excel)')}
        </button>
        {!!items?.length && (
          <button type="button" onClick={() => onItems(null)} aria-label={tr('Quitar la lista')}
                  className={`px-3 border border-glass-border text-text-muted ${box}`}><X className="w-4 h-4" /></button>
        )}
      </div>
      <input ref={fileRef} type="file" className="hidden"
             accept=".pdf,.xls,.xlsx,.csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
             onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
