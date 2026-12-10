'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calculator, Check, Crown, Download, FileCheck2, Landmark, Lock, Receipt } from 'lucide-react';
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
import { estimateTax } from '@/lib/taxCalc';
import { CalcValue, MoneyCalc } from '@/components/tax/TaxAmount';
import { ExogenaCard } from '@/components/tax/ExogenaCard';
import { TaxDocFiles } from '@/components/tax/TaxDocFiles';

// Prepara tu declaración: lista de documentos (gratis); patrimonio, retenciones, aportes y el reporte para
// el contador (Premium). Lo escrito se guarda en el perfil por año (users.taxPrep[año]).
export function TaxPrepSection({ y, premium, card, overrides, setOverride }: {
  y: TaxYear; premium: boolean; /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; card: string;
  overrides: Record<string, number>; setOverride: (key: string, n: number | null) => void;
}) {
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

  // Solo se escribe lo que cambió (así no se pisan los valores corregidos con el lápiz)
  const save = (patch: Partial<TaxPrepData>) => {
    setData(d => ({ ...d, ...patch }));
    if (user) updateUserProfile(user.uid, { taxPrep: { [y.year]: patch } }).catch(e => console.error('Declaración:', e));
  };
  const docs = data.docs || [];
  // 📎 Archivos de cada documento; al cargar uno, el documento queda marcado como listo
  const files = data.files || {};
  const setFiles = (id: string, ids: string[]) => save({
    files: { ...files, [id]: ids },
    ...(ids.length && !docs.includes(id) ? { docs: [...docs, id] } : {}),
  });
  const fileButton = (id: string, title: string) => (
    <TaxDocFiles userId={user?.uid} title={title} ids={files[id] || []} onChange={ids => setFiles(id, ids)} />
  );
  const baseDone =TAX_DOCS.filter(d => docs.includes(d.id)).length; // los de la lista general (sin los de la exógena)
  const toggleDoc = (id: string) => save({ docs: docs.includes(id) ? docs.filter(d => d !== id) : [...docs, id] });

  // Patrimonio con lo que ya está en FLOWI (saldos de hoy) + lo que escribe la persona
  const worth = useMemo(() => {
    const states = accountStates(accounts, transactions, transfers, investments, debts);
    return netWorth(states, investments, debts);
  }, [accounts, transactions, transfers, investments, debts]);
  const flowiAssets = overrides['pat:assets'] ?? worth.assets;
  const flowiDebts = overrides['pat:debts'] ?? worth.liabilities;
  const pat = patrimony(flowiAssets, flowiDebts, { ...data, overrides }, y.uvt);
  const calc = useMemo(() => estimateTax(y, data, Object.fromEntries(y.helpful.map(h => [h.label, h.amount]))), [y, data]);

  const box = 'rounded-xl t-sq';
  const input = `w-full bg-glass border border-glass-border px-3 py-2 text-sm text-text-primary text-right focus:outline-none focus:border-accent ${box}`;
  // Se llama como función ({Money(...)}), no como <Money/>: así no se vuelve a montar y no se cierra la calculadora
  const Money = ({ field, label, hint }: { field: keyof TaxPrepData; label: string; hint?: string }) => (
    <label className="grid grid-cols-[1fr_9rem] items-center gap-2 text-xs">
      <span><span className="text-text-primary">{label}</span>{hint && <span className="block text-[10px] text-text-muted">{hint}</span>}</span>
      <MoneyCalc key={`${y.year}-${field}`} value={(data[field] as number) || 0} label={label} className={input}
                 onSave={n => save({ [field]: n } as Partial<TaxPrepData>)} />
    </label>
  );

  const download = () => {
    const csv = accountantCsv(y, pat, data, profile?.name || user?.displayName || '', s => tr(s), calc);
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
          <span className="text-xs text-text-muted">{baseDone}/{TAX_DOCS.length}</span>
        </div>
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-accent rounded-full transition-all" style={{ width: `${Math.round((baseDone / TAX_DOCS.length) * 100)}%` }} /></div>
        <ExogenaCard year={y.year} items={data.exogena || undefined} docs={docs} toggleDoc={toggleDoc} fileButton={fileButton}
                     onItems={items => save(items
                       ? { exogena: items, docs: docs.includes('exogena') ? docs : [...docs, 'exogena'] } // ya tiene el reporte
                       : { exogena: null, docs: docs.filter(d => !d.startsWith('exo:')) })} />
        {!!data.exogena?.length && <p className="text-[11px] text-text-muted pt-1">{tr('Además, revisa estos documentos generales:')}</p>}
        <ul className="space-y-1.5">
          {TAX_DOCS.map(d => {
            const on = docs.includes(d.id);
            return (
              <li key={d.id} className="flex items-start gap-2">
                <button type="button" onClick={() => toggleDoc(d.id)} className="flex-1 min-w-0 flex items-start gap-2.5 text-left py-1">
                  <span className={`mt-0.5 w-5 h-5 shrink-0 flex items-center justify-center border rounded-md t-sq ${on ? 'bg-accent border-accent text-black' : 'border-glass-border'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                  <span className="min-w-0">
                    <span className={`block text-xs ${on ? 'text-text-muted line-through' : 'text-text-primary'}`}>{tr(d.title)}</span>
                    <span className="block text-[10px] text-text-muted">{tr(d.from)}</span>
                  </span>
                </button>
                {d.id !== 'borrador' && fileButton(d.id, tr(d.title))}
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
            {Money({ field: 'retenciones', label: tr('Retención en la fuente'), hint: tr('Lo que ya te descontaron para la DIAN') })}
            {Money({ field: 'salud', label: tr('Aportes obligatorios a salud') })}
            {Money({ field: 'pension', label: tr('Aportes obligatorios a pensión') })}
            {Money({ field: 'interesesVivienda', label: tr('Intereses de crédito de vivienda'), hint: tr('Del certificado del banco') })}
            <label className="grid grid-cols-[1fr_9rem] items-center gap-2 text-xs">
              <span><span className="text-text-primary">{tr('Dependientes')}</span><span className="block text-[10px] text-text-muted">{tr('Hijos u otras personas que dependen de ti (máximo 4)')}</span></span>
              <select value={data.dependientes || 0} onChange={e => save({ dependientes: Number(e.target.value) })} className={input}>
                {[0, 1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>

          {/* Cálculo aproximado del impuesto */}
          <div className="space-y-2">
            <p className="text-sm font-bold text-text-primary flex items-center gap-2"><Calculator className="w-4 h-4 text-accent" /> {tr('Cálculo aproximado del impuesto')}</p>
            <div className={`border ${box} border-glass-border divide-y divide-glass-border/50`}>
              {calc.steps.map(st => (
                <div key={st.label} className={`flex justify-between gap-3 px-3 py-2 text-xs ${st.kind === 'total' ? 'bg-white/[0.03]' : ''}`}>
                  <span className="min-w-0">
                    <span className={st.kind === 'total' ? 'font-semibold text-text-primary' : 'text-text-secondary'}>{tr(st.label)}</span>
                    {st.note && <span className="block text-[10px] text-text-muted">{st.note.includes('UVT') && /^\d/.test(st.note) ? st.note : tr(st.note)}</span>}
                  </span>
                  <span className={`shrink-0 font-semibold ${st.kind === 'sub' ? 'text-red-400' : 'text-text-primary'}`}>{st.kind === 'sub' && st.value ? '− ' : ''}{fmt(st.value)}</span>
                </div>
              ))}
            </div>
            <div className={`p-4 text-center border ${box} ${calc.saldo > 0 ? 'border-amber-400/50 bg-amber-400/5' : 'border-accent/50 bg-accent/5'}`}>
              <p className="text-[11px] text-text-muted">{calc.saldo > 0 ? tr('Pagarías aproximadamente') : calc.saldo < 0 ? tr('Te devolverían aproximadamente') : tr('No pagarías impuesto')}</p>
              <p className={`text-2xl font-bold ${calc.saldo > 0 ? 'text-amber-400' : 'text-accent'} t-syne`}>{fmt(Math.abs(calc.saldo))}</p>
              <p className="text-[10px] text-text-muted mt-1">{tr('Impuesto {a} − retenciones {b}. Sin anticipo, descuentos ni factura electrónica.', { a: fmt(calc.impuestoTotal), b: fmt(calc.retenciones) })}</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-bold text-text-primary flex items-center gap-2"><Landmark className="w-4 h-4 text-accent" /> {tr('Patrimonio al 31 de diciembre')}</p>
            <CalcValue label={tr('Cuentas, inversiones y lo que te deben (FLOWI)')} value={flowiAssets} auto={worth.assets} edited={overrides['pat:assets'] !== undefined}
                       onSave={n => setOverride('pat:assets', n)} onReset={() => setOverride('pat:assets', null)} input={input} />
            {Money({ field: 'casa', label: tr('Casa o apartamento'), hint: tr('Avalúo catastral (recibo del predial)') })}
            {Money({ field: 'vehiculo', label: tr('Vehículo'), hint: tr('Valor del impuesto vehicular') })}
            {Money({ field: 'otrosBienes', label: tr('Otros bienes') })}
            <CalcValue label={tr('Deudas (FLOWI)')} value={flowiDebts} auto={worth.liabilities} edited={overrides['pat:debts'] !== undefined}
                       onSave={n => setOverride('pat:debts', n)} onReset={() => setOverride('pat:debts', null)} input={input} />
            {Money({ field: 'otrasDeudas', label: tr('Otras deudas'), hint: tr('Las que no tienes registradas en FLOWI') })}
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
                  className={`w-full py-3 text-sm font-semibold flex items-center justify-center gap-2 bg-accent text-black rounded-2xl t-sq`}>
            <Download className="w-4 h-4" /> {tr('Descargar reporte para el contador (Excel)')}
          </button>
        </div>
        {!premium && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 p-4 text-center">
            <Lock className="w-6 h-6 text-amber-400" />
            <p className="text-sm font-semibold text-text-primary">{tr('Patrimonio, retenciones y el reporte para el contador son Premium')}</p>
            <button type="button" onClick={() => router.push('/planes')} className={`px-4 py-2 text-sm font-semibold bg-accent text-black flex items-center gap-1.5 rounded-xl t-sq`}>
              <Crown className="w-4 h-4" /> {tr('Ver Premium')}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
