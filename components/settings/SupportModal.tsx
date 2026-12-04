'use client';
import { SupportProject } from '@/components/settings/SupportProject';
import { Sheet } from '@/components/ui';

// La misma información de "Apoyar a FLOWI" de Configuración, en un modal (desde "Tu siguiente acción")
export function SupportModal({ onClose }: { onClose: () => void }) {
  return (
    <Sheet variant="dialog" backdrop="theme" showClose onClose={onClose} z={100} className="max-w-md max-h-[88dvh] overflow-y-auto">
      <SupportProject />
    </Sheet>
  );
}
