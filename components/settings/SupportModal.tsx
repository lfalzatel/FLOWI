'use client';
import { tr } from '@/lib/i18n';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { SupportProject } from '@/components/settings/SupportProject';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';

// La misma información de "Apoyar a FLOWI" de Configuración, en un modal (desde "Tu siguiente acción")
export function SupportModal({ onClose }: { onClose: () => void }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <ModalBackdrop onClick={onClose} />
      <div className={`relative z-10 w-full max-w-md max-h-[88dvh] overflow-y-auto glass-dropdown p-5 animate-fade-in-up rounded-3xl t-sq t-dialog`}>
        <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className={`absolute top-4 right-4 text-text-secondary hover:text-text-primary t-acc`}><X className="w-5 h-5" /></button>
        <SupportProject />
      </div>
    </div>,
    document.body,
  );
}
