'use client';
import { tr, trTech } from '@/lib/i18n';
import { AlertTriangle, Terminal } from 'lucide-react';
import { AlertDialog, useThemeKind } from '@/components/ui';

interface Props {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

// "¿Seguro que quieres…?" antes de borrar o de algo que no se deshace. Usa la ventana de aviso del kit.
export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  onConfirm,
  onCancel,
}: Props) {
  // En Cyber/Kilo cambian los textos y el ícono (estilo «terminal»); los colores los pone el kit
  const { isTech } = useThemeKind();
  if (!isOpen) return null;

  return (
    <AlertDialog
      tone="danger"
      icon={isTech ? Terminal : AlertTriangle}
      iconClassName={isTech ? 'animate-pulse' : ''}
      badge={isTech ? trTech('SYS_WARN :: CRITICAL', 'Acción Crítica') : tr('Acción Crítica')}
      title={title}
      cancelLabel={isTech ? `[ ESC // ${cancelText.toUpperCase()} ]` : cancelText}
      confirmLabel={isTech ? `[ EXEC // ${confirmText.toUpperCase()} ]` : confirmText}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {message}
    </AlertDialog>
  );
}
