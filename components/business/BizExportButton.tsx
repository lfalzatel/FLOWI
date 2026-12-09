'use client';
import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { Business } from '@/lib/businesses';
import type { Transaction } from '@/lib/firestore';
import { businessSheets, exportFileName } from '@/lib/bizExport';

// Mi negocio › Descargar en Excel: todo el negocio en un archivo .xlsx (una hoja por tema). Siempre gratis.
export function BizExportButton({ card, biz, txs }: { card: string; biz: Business; txs: Transaction[] }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const sheets = businessSheets(biz.products, txs, tr);
  if (!sheets.length) return null;

  const run = async () => {
    setBusy(true); setErr('');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      for (const s of sheets) {
        const ws = XLSX.utils.json_to_sheet(s.rows);
        ws['!cols'] = Object.keys(s.rows[0]).map(k => ({ wch: Math.min(40, Math.max(k.length, ...s.rows.map(r => String(r[k] ?? '').length)) + 2) }));
        XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
      }
      const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = exportFileName(biz.name);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch { setErr(tr('No se pudo crear el archivo. Inténtalo de nuevo.')); }
    finally { setBusy(false); }
  };

  return (
    <section className={`${card} p-4`}>
      <button type="button" onClick={run} disabled={busy} className="w-full flex items-center gap-3 text-left disabled:opacity-60">
        <FileSpreadsheet className="w-5 h-5 text-emerald-500 shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-text-primary">{busy ? tr('Creando el archivo…') : tr('Descargar en Excel')}</span>
          <span className="block text-[11px] text-text-muted">{sheets.map(s => s.name).join(' · ')}</span>
        </span>
      </button>
      {err && <p className="text-xs text-red-400 mt-2">{err}</p>}
    </section>
  );
}
