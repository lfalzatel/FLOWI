'use client';
import { ReactNode, useEffect } from 'react';
import { Sheet } from './Sheet';

// Ventana de aviso de FLOWI: ícono, etiqueta pequeña, título, mensaje y uno o dos botones.
// La usan "¿Seguro que quieres borrar?" (ConfirmDialog) y los avisos de notificaciones.
//  tone="danger"  → rojo (borrar, acciones que no se deshacen)
//  tone="accent"  → color del tema (preguntas y avisos normales)
//  tone="warning" → ámbar (algo bloqueado o que necesita atención)
// El estilo (y cómo cambia en Cyber/Kilo) está en app/ui-kit.css, clases ui-alert-*.
export function AlertDialog({
  icon: Icon, iconClassName = '', tone = 'accent', badge, title, children,
  confirmLabel, cancelLabel, onConfirm, onCancel, z = 9999,
}: {
  icon: any;
  iconClassName?: string;
  tone?: 'danger' | 'accent' | 'warning';
  badge?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: ReactNode;
  /** Sin cancelLabel queda un solo botón (avisos de "Entendido") */
  cancelLabel?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  z?: number;
}) {
  // Mientras el aviso está abierto, la página de atrás no se desplaza
  useEffect(() => {
    const el = document.documentElement;
    el.style.overflow = 'hidden';
    return () => { el.style.overflow = ''; };
  }, []);

  return (
    <Sheet variant="dialog" backdrop="theme" showClose onClose={onCancel} z={z}
           className={`ui-alert ui-alert-${tone} shadow-2xl overflow-hidden`}>
      <div className="flex items-center gap-3 mb-4 pr-6">
        <div className="ui-alert-icon"><Icon className={`w-5 h-5 ${iconClassName}`} /></div>
        <div className="min-w-0">
          {badge && <span className="ui-alert-badge">{badge}</span>}
          <h3 className="ui-alert-title">{title}</h3>
        </div>
      </div>
      {children && <div className="ui-alert-text">{children}</div>}
      <div className="flex flex-col sm:flex-row gap-2.5">
        {cancelLabel && (
          <button type="button" onClick={onCancel} className="ui-btn ui-btn-secondary flex-1">{cancelLabel}</button>
        )}
        <button type="button" onClick={onConfirm}
                className={`ui-btn flex-1 ${tone === 'danger' ? 'ui-btn-danger' : 'ui-btn-primary'}`}>{confirmLabel}</button>
      </div>
    </Sheet>
  );
}
