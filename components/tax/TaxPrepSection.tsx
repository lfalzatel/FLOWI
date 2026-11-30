'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Crown, Download, FileCheck2, Landmark, Lock, Receipt } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/components/DataProvider';
import { useAccounts } from '@/hooks/useAccounts';
import { useInvestments } from '@/hooks/useInvestments';
import { useDebts } from '@/hooks/useDebts';
import { accountStates, netWorth } from '@/lib/accounts';
import { updateUserProfile } from '@/lib/firestore';
import { formatCurrency } from '@/lib/format';
import type { TaxYear } from '@/lib/taxSummary';
import { TOPE_PATRIMONIO_UVT } from '@/lib/taxSummary';
import { accountantCsv, patrimony, TAX_DOCS, type TaxPrepData } from '@/lib/taxPrep';

// Prepara tu declaración: lista de documentos (gratis); patrimonio, retenciones, aportes y el reporte para
// el contador (Premium). Lo escrito se guarda en el perfil por año (users.taxPrep[año]).
export function TaxPrepSection({ y, premium, isTech, card }: { y: TaxYear; premium: boolean; isTech: boolean; card: string }) {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { transactions } = useData();
  const { accounts, transfers } = useAccounts();
  const { investments } = useInvestments();
  const { debts } = useDebts();
  const fmt = (n: number) => formatCurrency(n, 'COP');
  const saved: TaxPrepData = ((profile as any)?.taxPrep || {})[y.year] || {};
  const [data, setData] = useState<TaxPrepData>(saved);
  useEffect(() => { setData(((profile as any)?.taxPrep || {})[y.year] || {}); }, [y.year, !!profile]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (patch: Partial<TaxPrepData>) => {
    const next = { ...data, ...patch };
    setData(next);
    if (user) updateUserProfile(user.uid, { taxPrep: { [y.year]: next } }).catch(e => console.error('Declaración:', e));
  };
  const docs = data.docs || [];
  const toggleDoc = (id: string) => save({ docs: docs.includes(id) ? docs.filter(d => d !== id) : [...docs, id] });

  // Patrimonio con lo que ya está en FLOWI (saldos de hoy) + lo que escribe la persona
  const worth = useMemo(() => {
    const states = accountStates(accounts, transactions, transfers, investments, debts);
    return netWorth(states, investments, debts);
  }, [accounts, transactions, transfers, investments, debts]);
  const pat = patrimony(worth.assets, worth.liabilities, data, y.uvt);

  const box = isTech ? 'rounded-none' : 'rounded-xl';
  const input = `w-full bg-glass border border-glass-border px-3 py-2 text-sm text-text-primary text-right focus:outline-none focus:border-accent ${box}`;
  const Money = (m: { field: keyof TaxPrepData; label: string; hint?: string }) => <MoneyField {...m} data={data} save={save} year={y.year} input={input} />;

  const download = () => {
    const csv = accountantCsv(y, pat, data, profile?.name || user?.displayName || '', s => tr(s));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `flowi-declaracion-${y.year}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <>
      {/* Documentos (gratis) */}
      <section className={`${card} p-5 space-y-3`}>
        <div className="flex items-center gap-2">
          <FileCheck2 className="w-5 h-5 text-accent" />
          <p className="text-sm font-bold text-text-primary flex-1">{tr('Prepara tu declaración: documentos')}</p>
          <span className="text-xs text-text-muted">{docs.length}/{TAX_DOCS.length}</span>
        </div>
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-accent rounded-full transition-all" style={{ width: `${Math.round((docs.length / TAX_DOCS.length) * 100)}%` }} /></div>
        <ul className="space-y-1.5">
          {TAX_DOCS.map(d => {
            const on = docs.includes(d.id);
            return (
              <li key={d.id}>
                <button type="button" onClick={() => toggleDoc(d.id)} className="w-full flex items-start gap-2.5 text-left py-1">
                  <span className={`mt-0.5 w-5 h-5 shrink-0 flex items-center justify-center border ${isTech ? 'rounded-none' : 'rounded-md'} ${on ? 'bg-accent border-accent text-black' : 'border-glass-border'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                  <span className="min-w-0">
                    <span className={`block text-xs ${on ? 'text-text-muted line-through' : 'text-text-primary'}`}>{tr(d.title)}</span>
                    <span className="block text-[10px] text-text-muted">{tr(d.from)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Patrimonio, retenciones, aportes y reporte (Premium) */}
      <section className={`${card} p-5 space-y-4 relative overflow-hidden`}>
        <div className={premium ? 'space-y-4' : 'space-y-4 blur-sm select-none pointer-events-none'} aria-hidden={!premium}>
          <div className="space-y-2">
            <p className="text-sm font-bold text-text-primary flex items-center gap-2"><Receipt className="w-4 h-4 text-accent" /> {tr('Retenciones y aportes')}</p>
            <p className="text-[11px] text-text-muted">{tr('Cópialos de tu certificado de ingresos y retenciones (formulario 220).')}</p>
            <Money field="retenciones" label={tr('Retención en la fuente')} hint={tr('Lo que ya te descontaron para la DIAN')} />
            <Money field="salud" label={tr('Aportes obligatorios a salud')} />
            <Money field="pension" label={tr('Aportes obligatorios a pensión')} />
          </div>

          <div className="space-y-2">
            <p className="text-sm font-bold text-text-primary flex items-center gap-2"><Landmark className="w-4 h-4 text-accent" /> {tr('Patrimonio al 31 de diciembre')}</p>
            <div className="flex justify-between text-xs"><span className="text-text-secondary">{tr('Cuentas, inversiones y lo que te deben (FLOWI)')}</span><span className="font-semibold text-text-primary">{fmt(pat.flowiAssets)}</span></div>
            <Money field="casa" label={tr('Casa o apartamento')} hint={tr('Avalúo catastral (recibo del predial)')} />
            <Money field="vehiculo" label={tr('Vehículo')} hint={tr('Valor del impuesto vehicular')} />
            <Money field="otrosBienes" label={tr('Otros bienes')} />
            <div className="flex justify-between text-xs"><span className="text-text-secondary">{tr('Deudas (FLOWI)')}</span><span className="font-semibold text-text-primary">{fmt(pat.flowiDebts)}</span></div>
            <Money field="otrasDeudas" label={tr('Otras deudas')} hint={tr('Las que no tienes registradas en FLOWI')} />
            <div className={`p-3 space-y-1 border ${box} ${pat.overTope ? 'border-amber-400/50 bg-amber-400/5' : 'border-glass-border'}`}>
              <div className="flex justify-between text-sm"><span className="text-text-secondary">{tr('Patrimonio bruto')}</span><span className="font-bold text-text-primary">{fmt(pat.bruto)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-text-secondary">{tr('Patrimonio líquido')}</span><span className="font-bold text-text-primary">{fmt(pat.liquido)}</span></div>
              <p className={`text-[11px] ${pat.overTope ? 'text-amber-400' : 'text-text-muted'}`}>
                {pat.overTope ? tr('Pasa de {a} ({b} UVT): por patrimonio te toca declarar.', { a: fmt(pat.tope), b: TOPE_PATRIMONIO_UVT }) : tr('Tope de patrimonio: {a} ({b} UVT).', { a: fmt(pat.tope), b: TOPE_PATRIMONIO_UVT })}
              </p>
              <p className="text-[10px] text-text-muted">{tr('Los saldos de FLOWI son los de hoy: el 31 de diciembre usa los de tus certificados bancarios.')}</p>
            </div>
          </div>

          <button type="button" onClick={download}
                  className={`w-full py-3 text-sm font-semibold flex items-center justify-center gap-2 bg-accent text-black ${isTech ? 'rounded-none' : 'rounded-2xl'}`}>
            <Download className="w-4 h-4" /> {tr('Descargar reporte para el contador (Excel)')}
          </button>
        </div>
        {!premium && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 p-4 text-center">
            <Lock className="w-6 h-6 text-amber-400" />
            <p className="text-sm font-semibold text-text-primary">{tr('Patrimonio, retenciones y el reporte para el contador son Premium')}</p>
            <button type="button" onClick={() => router.push('/planes')} className={`px-4 py-2 text-sm font-semibold bg-accent text-black flex items-center gap-1.5 ${isTech ? 'rounded-none' : 'rounded-xl'}`}>
              <Crown className="w-4 h-4" /> {tr('Ver Premium')}
            </button>
          </div>
        )}
      </section>
    </>
  );
}

// Campo de plata: se guarda al salir del campo (fuera del componente para no perder el foco al escribir)
function MoneyField({ field, label, hint, data, save, year, input }: {
  field: keyof TaxPrepData; label: string; hint?: string; data: TaxPrepData; save: (p: Partial<TaxPrepData>) => void; year: number; input: string;
}) {
  const [v, setV] = useState(String((data[field] as number) || ''));
  useEffect(() => { setV(String((data[field] as number) || '')); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="grid grid-cols-[1fr_9rem] items-center gap-2 text-xs">
      <span><span className="text-text-primary">{label}</span>{hint && <span className="block text-[10px] text-text-muted">{hint}</span>}</span>
      <input inputMode="numeric" value={v ? Number(v).toLocaleString('es-CO') : ''} placeholder="$ 0" className={input}
             onChange={e => setV(e.target.value.replace(/[^\d]/g, ''))}
             onBlur={() => { const n = Number(v) || 0; if (n !== ((data[field] as number) || 0)) save({ [field]: n } as Partial<TaxPrepData>); }} />
    </label>
  );
}
