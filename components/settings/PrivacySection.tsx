'use client';
import { ShieldCheck, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useThemeKind } from '@/components/ui';
import { tr, trTech } from '@/lib/i18n';
import { MyDataRows } from '@/components/settings/MyDataRows';

// Al volver de Privacidad y términos se abre otra vez esta sección (la página lo lee)
export const LEGAL_RETURN = 'flowi-cfg-legal-return';

// Configuración → Datos y privacidad: política y términos, y Mis datos (descargar, borrar, eliminar cuenta)
export function PrivacySection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const router = useRouter();
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos tech («MI_PERFIL», «TEMAS»…)

  return (
    <>
    <section className="space-y-3" data-tour="cfg-privacidad">
      <button 
        onClick={onToggle}
        className={`w-full flex items-center justify-between ml-2 pr-2 t-flush`}
      >
        <h2 className={`font-semibold text-sm text-red-400 t-syne t-mono t-bold t-up t-wide`}>{tr('Datos y Privacidad')}</h2>
        {open ? <ChevronUp className={`w-4 h-4 text-text-muted`} /> : <ChevronDown className={`w-4 h-4 text-text-muted`} />}
      </button>

      {open && (
        <div className={`overflow-hidden transition-all glass-card border-red-500/20 rounded-2xl animate-fade-in t-sq`}>
        <button data-tour="set-legal" type="button" onClick={() => { try { sessionStorage.setItem(LEGAL_RETURN, String(Date.now())); } catch { /* nada */ } router.push('/legal'); }}
                className={`w-full flex items-center justify-between p-4 border-b hover:bg-glass transition-colors t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-emerald-500/10 t-sq`}>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('PRIVACIDAD_Y_TERMINOS', 'Política de privacidad y términos') : tr('Política de privacidad y términos')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('COMO_CUIDAMOS_TUS_DATOS', 'Cómo cuidamos tus datos y las reglas del plan') : tr('Cómo cuidamos tus datos y las reglas del plan')}</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-text-muted" />
        </button>
        <MyDataRows />
        </div>
      )}
    </section>
    </>
  );
}
