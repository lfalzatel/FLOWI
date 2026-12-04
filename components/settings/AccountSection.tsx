'use client';
import { User, Compass, Key, Shield, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useThemeKind } from '@/components/ui';
import { tr, trTech } from '@/lib/i18n';
import { ProfileModal } from '@/components/forms/ProfileModal';

// Configuración → Cuenta y perfil: mi perfil, ver tutorial, contraseña (pronto) y rol
export function AccountSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { profile } = useAuth();
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos tech («MI_PERFIL», «TEMAS»…)
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  return (
    <>
    <section className="space-y-3" data-tour="cfg-cuenta">
      <button 
        onClick={onToggle}
        className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
      >
        <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Cuenta y Perfil')}</h2>
        {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
      </button>
      
      {open && (
        <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
        <button data-tour="set-perfil" onClick={() => setIsProfileModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-accent/10 t-sq`}>
              <User className={`w-4 h-4 text-accent`} />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('MI_PERFIL', 'Mi perfil') : tr('Mi perfil')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('EDITAR_NOMBRE_FOTO_Y_TELEFONO', 'Editar nombre, foto y teléfono') : tr('Editar nombre, foto y teléfono')}</p>
            </div>
          </div>
          <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
        </button>

        <a data-tour="set-tutorial" href="/?tour=1" className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-accent/10 t-sq`}>
              <Compass className="w-4 h-4 text-accent" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('VER_TUTORIAL', 'Ver tutorial 🔊') : tr('Ver tutorial 🔊')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('REGISTRAR_Y_LEER_TU_INICIO', 'Cómo registrar y leer tu inicio, con voz opcional') : tr('Cómo registrar y leer tu inicio, con voz opcional')}</p>
            </div>
          </div>
          <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
        </a>

        <div className={`w-full flex items-center justify-between p-4 border-b opacity-50 cursor-not-allowed t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-blue-500/10 t-sq`}>
              <Key className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('CAMBIAR_CONTRASENA', 'Cambiar contraseña') : tr('Cambiar contraseña')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('ENVIAR_EMAIL_DE_RECUPERACION', 'Enviar email de recuperación') : tr('Enviar email de recuperación')}</p>
            </div>
          </div>
          <span className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-glass-strong text-text-muted t-mono`}>{tr('Pronto')}</span>
        </div>
        <div className="w-full flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-purple-500/10 t-sq`}>
              <Shield className="w-4 h-4 text-purple-400" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('ROL_DE_LA_CUENTA', 'Rol de la cuenta') : tr('Rol de la cuenta')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('NIVEL_DE_ACCESO_ACTUAL', 'Nivel de acceso actual') : tr('Nivel de acceso actual')}</p>
            </div>
          </div>
          <span className={`text-[10px] px-2 py-0.5 bg-glass-strong text-text-secondary rounded-full t-sq t-mono t-acc`}>{profile?.role || tr('Usuario')}</span>
        </div>
      </div>
      )}
    </section>
      {isProfileModalOpen && <ProfileModal onClose={() => setIsProfileModalOpen(false)} />}
    </>
  );
}
