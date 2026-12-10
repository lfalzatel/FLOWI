'use client';
import { useState } from 'react';
import { BellPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { addDebt, deleteExpense, Transaction, updateUserProfile } from '@/lib/firestore';
import { businessesPatch, getBusinesses, txBizId } from '@/lib/businesses';
import { restoreSale } from '@/lib/bizStock';
import { deletePhotoIfUnused } from '@/lib/receiptPhoto';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { ReminderFormModal } from '@/components/forms/ReminderFormModal';
import { triggerPowerAnimation } from '@/components/dashboard/PowerAnimation';
import { dateKey } from '@/lib/reminderDue';
import { useData } from '@/components/DataProvider';
import { useT, currentLocale, tr } from '@/lib/i18n';

// Al editar un movimiento: Eliminar, Pasar a deuda y "Recordarme este pago", con sus avisos de confirmación.
// El recordatorio usa el mismo nombre y categoría, el mismo día de cada mes.
export function EditActions({ tx, type, busy, amountNum, amount, category, description, onClose, onSuccess }: {
  tx: Transaction;
  type: 'gasto' | 'ingreso';
  busy: boolean;         // el formulario está guardando
  amountNum: number;
  amount: string;        // como se escribió (para el texto del recordatorio)
  category: string;
  description: string;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const { t } = useT();
  const { user, profile } = useAuth();
  const { transactions } = useData();
  const [loading, setLoading] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showConfirmConvert, setShowConfirmConvert] = useState(false);
  const [showReminder, setShowReminder] = useState(false);

  const handleDelete = async () => {
    if (!tx.id) return;
    setLoading(true);
    try {
      const deletedAmount = amountNum;

      // ⚡ Respuesta optimista inmediata a 0ms para eliminación
      triggerPowerAnimation(deletedAmount, 'eliminacion');
      setShowConfirmDelete(false);
      onClose();

      await deleteExpense(tx.id);
      await deletePhotoIfUnused(tx.photoId, tx.id, transactions);
      if (tx.type === 'ingreso' && tx.saleId) {
        for (const x of transactions) if (x.type === 'gasto' && x.saleId === tx.saleId && x.id) await deleteExpense(x.id);
      }
      // Venta con productos: lo vendido vuelve al inventario (lib/bizStock.ts)
      if (tx.type === 'ingreso' && tx.saleItems?.length && user) {
        const list = getBusinesses(profile as any);
        const id = txBizId(tx, list[0].id);
        const next = list.map(b => (b.id === id ? { ...b, products: restoreSale(b.products, tx.saleItems!, new Date(), tr('Venta borrada')) } : b));
        if (JSON.stringify(next) !== JSON.stringify(list)) await updateUserProfile(user.uid, businessesPatch(next)).catch(() => {});
      }
      onSuccess?.();
    } catch (error) {
      console.error('Error deleting transaction:', error);
    } finally {
      setLoading(false);
      setShowConfirmDelete(false);
    }
  };

  const handleConvertToDebt = async () => {
    if (!tx.id || !user) return;
    setLoading(true);
    try {
      await addDebt({
        userId: user.uid,
        title: `${category} - ${description || 'Deuda'}`,
        totalAmount: amountNum,
        paidAmount: 0,
        status: 'pending',
      });
      await deleteExpense(tx.id);
      onSuccess?.();
      onClose();
    } catch (error) {
      console.error('Error converting to debt:', error);
    } finally {
      setLoading(false);
      setShowConfirmConvert(false);
    }
  };

  return (
    <>
      <div className="flex gap-2" data-tour="exp-edit-actions">
        <button
          type="button" data-tour="exp-delete"
          onClick={() => setShowConfirmDelete(true)}
          disabled={busy || loading}
          className={`flex-1 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-50 rounded-xl bg-red-500/10 text-red-400 hover:bg-red-500/20 text-xs t-sq t-up t-wide`}
        >
          {t('Eliminar')}
        </button>

        {type === 'gasto' && (
          <button
            type="button"
            onClick={() => setShowConfirmConvert(true)}
            disabled={busy || loading}
            className={`flex-1 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-50 rounded-xl bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 text-xs t-sq t-up t-wide`}
          >
            {t('Pasar a Deuda')}
          </button>
        )}
      </div>
      {type === 'gasto' && (
      <button
        type="button"
        onClick={() => setShowReminder(true)}
        disabled={busy || loading}
        className={`w-full flex items-center justify-center gap-2 py-3 font-bold transition-all active:scale-[0.98] disabled:opacity-50 bg-accent/10 text-accent hover:bg-accent/20 text-xs rounded-xl t-sq t-dialog t-up t-wide`}
      >
        <BellPlus className="w-4 h-4" /> {t('Recordarme este pago')}
      </button>
      )}

      <ConfirmDialog
        isOpen={showConfirmDelete}
        onCancel={() => setShowConfirmDelete(false)}
        onConfirm={handleDelete}
        title={tr('Eliminar Transacción')}
        message="¿Estás seguro de que deseas eliminar esta transacción? Esta acción no se puede deshacer y afectará tu balance."
        confirmText="Eliminar"
      />

      <ConfirmDialog
        isOpen={showConfirmConvert}
        onCancel={() => setShowConfirmConvert(false)}
        onConfirm={handleConvertToDebt}
        title={tr('Pasar a Deuda')}
        message="¿Estás seguro de que quieres convertir este gasto en una deuda activa? Se creará una deuda pendiente y se eliminará este gasto."
        confirmText="Convertir"
      />

      {/* La ventana del recordatorio tiene su propio formulario: su envío no debe llegar al del gasto */}
      {showReminder && (
        <div className="contents" onSubmit={(e) => e.stopPropagation()}>
        <ReminderFormModal
          prefill={{
            title: (description || category).trim(),
            category,
            type: 'monthly',
            dayOfMonth: (tx.date instanceof Date ? tx.date : tx.date.toDate()).getDate(),
            // Este gasto ya es el pago de ese mes: el recordatorio no debe salir como pendiente
            paidDates: [dateKey(tx.date instanceof Date ? tx.date : tx.date.toDate())],
            time: '08:00',
            description: `Último pago: $${Number(amount || 0).toLocaleString(currentLocale())}`,
          }}
          onClose={() => setShowReminder(false)}
          onSuccess={() => setShowReminder(false)}
        />
        </div>
      )}
    </>
  );
}
