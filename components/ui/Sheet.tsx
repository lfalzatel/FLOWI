'use client';
import { ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';

// Ventana de FLOWI con todo lo común: fondo oscuro que la cierra al tocarlo, tecla Escape,
// arrastre hacia abajo para cerrar (data-drag-close, lo maneja MotionManager), animación de
// entrada, título y botón X opcionales. El estilo de cada tema está en app/ui-kit.css.
//  variant="sheet"  → sale desde abajo en el celular (fondo sólido del tema)
//  variant="dialog" → tarjeta de vidrio centrada, más angosta (avisos y formularios cortos)
//  backdrop="theme" → detrás, las partículas y ondas del tema (ModalBackdrop) en vez del velo oscuro
//  dragClose        → permite cerrar arrastrando hacia abajo (por defecto solo en variant="sheet")
//  className="ui-bare" → sin relleno y en columna, para ventanas con encabezado, cuerpo y pie propios
//  className="ui-lg" / "ui-wide" / "ui-xl" → ventana más ancha (32rem / 48rem / 64rem)
// Ventanas abiertas, en orden (la última es la de encima)
const openSheets: symbol[] = [];

export function Sheet({ title, subtitle, onClose, children, variant = 'sheet', showClose = false, z = 100, className = '', backdrop = 'plain', dragClose }: {
  title?: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  variant?: 'sheet' | 'dialog';
  showClose?: boolean;
  z?: number;
  className?: string;
  backdrop?: 'plain' | 'theme';
  dragClose?: boolean;
}) {
  // Escape cierra solo la ventana de más arriba (si hay una encima de otra, no se cierran las dos)
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const id = Symbol('sheet');
    openSheets.push(id);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && openSheets[openSheets.length - 1] === id) closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); openSheets.splice(openSheets.indexOf(id), 1); };
  }, []);

  if (typeof document === 'undefined') return null;
  const dialog = variant === 'dialog';
  return createPortal(
    <div className={`fixed inset-0 flex justify-center ${dialog ? 'items-center p-4' : 'items-end sm:items-center'}`} style={{ zIndex: z }}
         role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      {backdrop === 'theme'
        ? <ModalBackdrop onClick={onClose} />
        : <div className={`ui-backdrop ${dialog ? 'backdrop-blur-sm' : ''}`} onClick={onClose} aria-hidden="true" />}
      <div data-drag-close={(dragClose ?? !dialog) ? true : undefined} data-form-flow={dialog ? true : undefined} className={`${dialog ? 'ui-dialog glass-dropdown' : 'ui-sheet'} animate-fade-in-up ${className}`}>
        {showClose && (
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')} className="ui-close"><X className="w-5 h-5" /></button>
        )}
        {(title || subtitle) && (
          <div className={`mb-3 ${showClose ? 'pr-8' : ''}`}>
            {title && <h2 className="ui-title">{title}</h2>}
            {subtitle && <p className="text-xs text-text-muted mt-0.5">{subtitle}</p>}
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}
