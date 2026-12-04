'use client';
import { useT } from '@/lib/i18n';

// Pie del formulario, siempre visible y con fondo sólido: "Siguiente" en el registro rápido o mientras se
// agrega un producto; si no, Guardar y "Guardar y otro" (y "Guardar sin categoría" si falta la categoría)
export function SaveFooter({ type, editing, loading, amountOk, needsCategory, sharedOver, flowNext, draftNext, onNoCategory, onAgain }: {
  type: 'gasto' | 'ingreso';
  editing: boolean;
  loading: boolean;
  amountOk: boolean;      // hay un monto mayor que cero
  needsCategory: boolean;
  sharedOver: boolean;    // en un compartido, los demás suman más que el total
  flowNext: (() => void) | null;
  draftNext: (() => void) | null;
  onNoCategory: () => void;
  onAgain: () => void;
}) {
  const { t } = useT();
  return (
    <div className={`shrink-0 px-5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t bg-card border-glass-border t-deep t-line`}>
                {needsCategory && !flowNext && (
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] normal-case">
                    <span className="text-amber-300">{t('Elige una categoría arriba o escribe en qué fue.')}</span>
                    <button type="submit" disabled={loading || !amountOk}
                            onClick={onNoCategory}
                            className="shrink-0 font-semibold text-text-secondary underline disabled:opacity-50">
                      {t('Guardar sin categoría')}
                    </button>
                  </div>
                )}
                {!draftNext && flowNext ? (
                  <button type="button" onClick={flowNext} disabled={!amountOk}
                          className={`w-full py-3.5 font-bold transition-all active:scale-[0.98] disabled:opacity-50 rounded-xl text-white hover:opacity-90 t-cta`}>
                    {t('Siguiente')} →
                  </button>
                ) : draftNext ? (
                  // Agregando un producto: un solo botón que salta al siguiente campo (nombre → cantidad → precio → agregar)
                  <div className="flex justify-end">
                    <button type="button" onClick={() => draftNext()}
                            className={`px-6 py-2.5 text-sm font-bold transition-all active:scale-[0.98] rounded-xl text-white hover:opacity-90 t-cta`}>
                      {t('Siguiente')} →
                    </button>
                  </div>
                ) : (
                <div className="flex gap-2">
                  <button
                    type="submit" data-tour="exp-save"
                    disabled={loading || !amountOk || needsCategory || sharedOver}
                    className={`flex-1 py-3.5 font-bold transition-all active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 rounded-xl text-white hover:opacity-90 t-cta`}
                  >
                    {loading ? t('Guardando...') : editing ? t('Guardar Cambios') : (type === 'gasto' ? t('Guardar gasto') : t('Guardar ingreso'))}
                  </button>
                  {!editing && (
                    // Guarda y deja el formulario listo para el siguiente (mismo tipo, fecha y forma de pago)
                    <button type="submit" onClick={onAgain}
                            disabled={loading || !amountOk || needsCategory || sharedOver}
                            className={`shrink-0 px-3 py-3.5 text-xs font-bold border transition-all active:scale-[0.98] disabled:opacity-50 rounded-xl border-accent/40 text-accent t-sq t-up`}>
                      {t('Guardar y otro')}
                    </button>
                  )}
                </div>
                )}
              </div>
  );
}
