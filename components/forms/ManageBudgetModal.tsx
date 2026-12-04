'use client';

import { useState, useEffect } from 'react';
import { X, Wallet } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import { doc } from 'firebase/firestore';
import { updateDoc } from '@/lib/db';
import { formatCurrency } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { CurrencySign } from '@/hooks/useCurrencySymbol';
import { ModalBackdrop } from '@/components/effects/ModalBackdrop';

interface Props {
  onClose: () => void;
}

export function ManageBudgetModal({ onClose }: Props) {
  const { user, profile } = useAuth();

  const [budget, setBudget] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile?.budget) {
      setBudget(profile.budget.toString());
    }
  }, [profile]);

  // Bloquear scroll
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    html.style.overflow = 'hidden';
    html.style.height = '100%';
    body.style.overflow = 'hidden';
    body.style.height = '100%';
    return () => {
      html.style.overflow = '';
      html.style.height = '';
      body.style.overflow = '';
      body.style.height = '';
    };
  }, []);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const budgetValue = parseFloat(budget);
      await updateDoc(doc(db, 'users', user.uid), {
        budget: isNaN(budgetValue) ? 0 : budgetValue
      });
      onClose();
    } catch (err) {
      console.error('Error saving budget:', err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 t-mono t-up`}>
      <ModalBackdrop onClick={onClose} />
      <div 
        className={`w-full max-w-md relative z-10 animate-fade-in-up max-h-[95vh] overflow-y-auto glass-dropdown rounded-3xl t-sq t-dialog t-deep flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`flex items-center justify-between p-5 sm:p-6 border-b border-glass-border t-line`}>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 flex items-center justify-center bg-accent/20 rounded-xl t-sq`}>
              <Wallet className="w-5 h-5 text-accent" />
            </div>
            <div>
              <h2 className={`font-bold text-xl t-title t-widest`}>{tr('Presupuesto')}</h2>
              <p className={`text-xs mt-0.5 text-text-secondary t-mono t-muted t-up t-wide`}>{tr('Límite mensual')}</p>
            </div>
          </div>
          <button onClick={onClose} className={`p-2 rounded-xl transition-colors hover:bg-glass text-text-muted hover:text-text-primary t-acc`}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 overflow-y-auto">
          <label className={`block text-xs font-medium mb-2 text-text-secondary t-mono t-sub t-up t-widest`}>
            {tr('Monto de tu presupuesto mensual')}
          </label>
          <div className="relative">
            <span className={`absolute left-4 top-1/2 -translate-y-1/2 font-bold text-text-muted t-mono t-acc`}><CurrencySign /></span>
            <input autoComplete="off"
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="Ej. 1500000"
              className={`w-full pl-8 pr-4 py-3 rounded-xl transition-all focus:outline-none bg-glass border border-glass-border focus:border-accent focus:bg-glass-hover text-text-primary text-lg t-syne t-mono t-acc t-line`}
            />
          </div>
          <p className={`mt-2 text-xs text-text-muted t-mono t-muted`}>
            {tr('Se usará para proyectar si cerrarás el mes gastando más de la cuenta.')}
          </p>
          {budget && !isNaN(parseFloat(budget)) && (
            <div className={`mt-4 p-3 rounded-xl text-sm bg-emerald-500/10 text-emerald-500 t-mono`}>
              Presupuesto configurado a: <strong>{formatCurrency(parseFloat(budget), profile?.currency)}</strong>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`p-5 sm:p-6 border-t mt-auto border-glass-border t-line`}>
          <button
            onClick={handleSave}
            disabled={saving}
            className={`w-full py-4 rounded-xl font-bold flex items-center justify-center transition-all ${saving ? 'opacity-50 cursor-not-allowed' : 'active:scale-[0.98]'} bg-gradient-to-r from-accent to-accent-dim t-on-accent shadow-lg shadow-accent/25 hover:opacity-90 t-syne t-mono t-sq t-tint t-edge t-acc t-up t-widest`}
          >
            {saving ? (
              <div className={`w-5 h-5 border-2 border-t-transparent rounded-full animate-spin border-current`} />
            ) : (
              'Guardar Presupuesto'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
