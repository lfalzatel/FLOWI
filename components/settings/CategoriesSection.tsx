'use client';
import { Shield, ChevronRight, ChevronDown, ChevronUp, PieChart, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { doc } from 'firebase/firestore';
import { useAuth } from '@/hooks/useAuth';
import { useThemeKind } from '@/components/ui';
import { tr, trTech } from '@/lib/i18n';
import { db } from '@/lib/firebase';
import { updateDoc } from '@/lib/db';
import { ManageCategoriesModal } from '@/components/forms/ManageCategoriesModal';
import { ManageUsersModal } from '@/components/forms/ManageUsersModal';

// Configuración → Categorías: gestionar categorías; el administrador también gestiona usuarios y restaura las categorías base
export function CategoriesSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { user, profile } = useAuth();
  const { isTech: isTechTheme } = useThemeKind(); // solo para los textos tech («MI_PERFIL», «TEMAS»…)
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const handleRestoreBaseCategories = async () => {
    if (!user) return;
    if (!window.confirm(tr('¿Quieres restaurar todas las categorías base que habías ocultado o reemplazado?'))) return;
    setRestoring(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), { hiddenCategories: [] });
      alert(tr('Categorías base restauradas con éxito. Recarga la página si es necesario.'));
    } catch (e) {
      console.error(e);
      alert(tr('Error al restaurar categorías.'));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <>
    <section className="space-y-3" data-tour="cfg-gestion">
      <button 
        onClick={onToggle}
        className={`w-full flex items-center justify-between ml-2 pr-2 t-flush t-bb`}
      >
        <h2 className={`font-semibold text-sm text-text-secondary t-syne t-mono t-hi2 t-bold t-up t-wide`}>{tr('Gestión')}</h2>
        {open ? <ChevronUp className={`w-4 h-4 text-text-muted t-acc`} /> : <ChevronDown className={`w-4 h-4 text-text-muted t-acc`} />}
      </button>

      {open && (
        <div className={`overflow-hidden transition-all glass-card rounded-2xl animate-fade-in t-flat`}>
        <button data-tour="set-cat-gestionar" onClick={() => setIsCategoriesModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-[var(--yellow)]/10 t-sq`}>
              <PieChart className="w-4 h-4 text-[var(--yellow)]" />
            </div>
            <div className="text-left">
              <p className={`text-sm font-medium t-hi t-mono t-up t-wide`}>{isTechTheme ? trTech('GESTIONAR_CATEGORIAS', 'Gestionar Categorías') : tr('Gestionar Categorías')}</p>
              <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('COLORES_E_ICONOS_DE_GASTOS', 'Colores e iconos de gastos') : tr('Colores e iconos de gastos')}</p>
            </div>
          </div>
          <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
        </button>
        
        {/* Admin only: Manage Users */}
        {profile?.role === 'admin' && (
          <>
            <button onClick={() => setIsUsersModalOpen(true)} className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b t-line-15`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-red-500/10 t-sq`}>
                  <Shield className="w-4 h-4 text-red-500" />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('GESTIONAR_USUARIOS', 'Gestionar Usuarios') : tr('Gestionar Usuarios')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('CAMBIAR_ROLES_Y_ADMINISTRAR_ACCESOS', 'Cambiar roles y administrar accesos') : tr('Cambiar roles y administrar accesos')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>

            <button data-tour="set-cat-restaurar" 
              onClick={handleRestoreBaseCategories} 
              disabled={restoring}
              className={`w-full flex items-center justify-between p-4 hover:bg-glass transition-colors border-b disabled:opacity-50 t-line-15`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 flex items-center justify-center rounded-xl bg-cyan-500/10 t-sq`}>
                  <RefreshCw className={`w-4 h-4 text-cyan-400 ${restoring ? 'animate-spin' : ''}`} />
                </div>
                <div className="text-left">
                  <p className={`text-sm font-medium text-text-primary t-mono t-hi2 t-up t-wide`}>{isTechTheme ? trTech('RESTAURAR_CATEGORIAS_BASE', 'Restaurar Categorías Base') : tr('Restaurar Categorías Base')}</p>
                  <p className={`text-[10px] text-text-muted t-mono t-muted`}>{isTechTheme ? trTech('VOLVER_A_VER_LAS_CATEGORIAS_POR_DEFECTO_OCULTAS', 'Volver a ver las categorías por defecto ocultas') : tr('Volver a ver las categorías por defecto ocultas')}</p>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-text-muted t-muted`} />
            </button>
          </>
        )}
      </div>
      )}
    </section>
      {isCategoriesModalOpen && <ManageCategoriesModal onClose={() => setIsCategoriesModalOpen(false)} />}
      {isUsersModalOpen && <ManageUsersModal onClose={() => setIsUsersModalOpen(false)} currentUserEmail={user?.email || undefined} />}
    </>
  );
}
