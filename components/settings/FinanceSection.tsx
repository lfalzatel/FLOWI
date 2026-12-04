'use client';
import { ChevronRight, ChevronDown, ChevronUp, Wallet, Globe, Calendar, FileText } from 'lucide-react';
import { useState } from 'react';
import { doc } from 'firebase/firestore';
import { useAuth } from '@/hooks/useAuth';
import { useThemeKind } from '@/components/ui';
import { tr, trTech } from '@/lib/i18n';
import { db } from '@/lib/firebase';
import { updateDoc } from '@/lib/db';
import { CURRENCIES, defaultCurrency } from '@/lib/format';
import { ManageBudgetModal } from '@/components/forms/ManageBudgetModal';

// Configuración → Finanzas: presupuesto mensual, moneda y lo que viene (inicio de mes, recurrentes)
export function FinanceSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { user, profile } = useAuth();
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos tech («MI_PERFIL», «TEMAS»…)
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);

  return (
    <>
    <section className="space-y-3" data-tour="cfg-finanzas">
      <button 
        onClick={onToggle}
        className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
      >
        <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Finanzas')}</h2>
        {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
      </button>

      {open && (
        <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
        <button data-tour="set-presupuesto" onClick={() => setIsBudgetModalOpen(true)} className={`w-full flex items-center justify-between p-4 border-b hover:bg-glass transition-colors t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-accent/10 t-sq`}>
              <Wallet className="w-4 h-4 text-accent" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('PRESUPUESTO_MENSUAL', 'Presupuesto mensual') : tr('Presupuesto mensual')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('DEFINE_UN_LIMITE_DE_GASTOS', 'Define un límite de gastos') : tr('Define un límite de gastos')}</p>
            </div>
          </div>
          <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
        </button>
        
        {/* Moneda Global */}
        <div data-tour="set-moneda" className={`w-full flex flex-col sm:flex-row sm:items-center justify-between p-4 border-b t-line-15`}>
          <div className="flex items-center gap-3 mb-2 sm:mb-0">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-green-500/10 t-sq`}>
              <Globe className="w-4 h-4 text-green-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('MONEDA_GLOBAL', 'Moneda Global') : tr('Moneda Global')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('SELECCIONA_EL_FORMATO', 'Selecciona el formato') : tr('Selecciona el formato')}</p>
            </div>
          </div>
          <select
            value={profile?.currency || defaultCurrency()}
            onChange={async (e) => {
              if (user) {
                await updateDoc(doc(db, 'users', user.uid), { currency: e.target.value });
              }
            }}
            className={`px-3 py-1.5 text-xs focus:outline-none transition-all bg-glass border border-glass-border text-text-primary rounded-xl t-sq t-line-40 t-acc t-mono t-up`}
          >
            {CURRENCIES.map(c => (
              <option key={c.code} value={c.code}>{c.code} - {tr(c.name)}</option>
            ))}
          </select>
        </div>

        <div className={`w-full flex items-center justify-between p-4 border-b opacity-50 cursor-not-allowed t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-blue-500/10 t-sq`}>
              <Calendar className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('DIA_DE_INICIO_DE_MES', 'Día de inicio de mes') : tr('Día de inicio de mes')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('EJ_DIA_15_O_DIA_30', 'Ej: Día 15 o Día 30') : tr('Ej: Día 15 o Día 30')}</p>
            </div>
          </div>
          <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
        </div>
        <div className="w-full flex items-center justify-between p-4 opacity-50 cursor-not-allowed">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--red)]/10 t-sq`}>
              <FileText className="w-4 h-4 text-[var(--red)]" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('GASTOS_RECURRENTES', 'Gastos recurrentes') : tr('Gastos recurrentes')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('NETFLIX_INTERNET_ETC', 'Netflix, Internet, etc.') : tr('Netflix, Internet, etc.')}</p>
            </div>
          </div>
          <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
        </div>
      </div>
      )}
    </section>
      {isBudgetModalOpen && <ManageBudgetModal onClose={() => setIsBudgetModalOpen(false)} />}
    </>
  );
}
