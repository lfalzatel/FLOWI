'use client';
import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
import { CalcAmountInput, type CalcAmountHandle } from '@/components/forms/CalcAmountInput';
import { ConfirmDialog } from '@/components/layout/ConfirmDialog';
import { currentLocale } from '@/lib/i18n';
import { formatCurrency } from '@/lib/format';

// Piezas de la declaración de renta: un campo de plata con la calculadora de FLOWI, y un valor que
// calcula FLOWI con un lápiz para corregirlo a mano (con aviso antes).

const fmtInput = (n: number) => (n ? n.toLocaleString(currentLocale(), { maximumFractionDigits: 2 }) : '');
const parseInput = (v: string) => { const n = Number(v.replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : Math.round(n); };

/** Campo de plata con la calculadora de FLOWI. Guarda un momento después de dejar de escribir. */
export function MoneyCalc({ value, onSave, label, className, autoOpen = false, onDone }: {
  value: number; onSave: (n: number) => void; label: string; /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; className: string; autoOpen?: boolean; onDone?: () => void;
}) {
  const [text, setText] = useState(fmtInput(value));
  const ref = useRef<CalcAmountHandle>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => { setText(fmtInput(value)); }, [value]);
  useEffect(() => { if (autoOpen) setTimeout(() => ref.current?.open(), 50); }, [autoOpen]);
  const last = useRef(value);
  const later = (n: number) => {
    last.current = n;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { if (n !== value) onSave(n); }, 900);
  };
  // "Listo" en la calculadora o Enter: guarda ya y avisa que terminó
  const finish = () => { clearTimeout(timer.current); if (last.current !== value) onSave(last.current); onDone?.(); };
  return (
    <CalcAmountInput ref={ref} value={text} className={className} label={label}
                     onType={raw => { setText(raw); later(parseInput(raw)); }}
                     onValue={n => { setText(fmtInput(n)); later(Math.round(n)); }}
                     onNext={onDone ? finish : undefined}
                     onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); finish(); } }}
                     toNum={parseInput} />
  );
}

/** Valor que calcula FLOWI. El lápiz avisa que es calculado y, si se confirma, deja escribir otro. */
export function CalcValue({ label, note, value, auto, edited, onSave, onReset, input, emphasis = false, sign = '' }: {
  label: string; note?: string; value: number; auto: number; edited: boolean;
  onSave: (n: number) => void; onReset: () => void; /** @deprecated El tema lo pone CSS (app/ui-kit.css, clases t-*); ya no se usa. */ isTech?: boolean; input: string; emphasis?: boolean; sign?: string;
}) {
  const [ask, setAsk] = useState(false);
  const [editing, setEditing] = useState(false);
  const fmt = (n: number) => formatCurrency(n, 'COP');
  return (
    <div className="py-1.5">
      <div className="flex justify-between items-start gap-3 text-xs">
        <span className="min-w-0">
          <span className={emphasis ? 'font-semibold text-text-primary' : 'text-text-secondary'}>{label}</span>
          {edited && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-400 text-[9px] font-bold uppercase">{tr('Editado')}</span>}
          {note && <span className="block text-[10px] text-text-muted">{note}</span>}
        </span>
        {!editing && (
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="font-semibold text-text-primary">{sign}{fmt(value)}</span>
            <button type="button" onClick={() => setAsk(true)} aria-label={tr('Corregir este valor')} className="p-1 text-text-muted hover:text-accent">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
      </div>
      {editing && (
        <div className="mt-1.5 flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <MoneyCalc value={value} className={input} label={label} autoOpen
                       onSave={n => onSave(n)} onDone={() => setEditing(false)} />
          </div>
          <button type="button" onClick={() => setEditing(false)} className="px-3 py-2 text-xs font-semibold text-accent border border-accent/40 rounded-lg">{tr('Listo')}</button>
        </div>
      )}
      {edited && !editing && (
        <button type="button" onClick={onReset} className="mt-0.5 flex items-center gap-1 text-[10px] text-accent underline">
          <RotateCcw className="w-3 h-3" /> {tr('Volver al valor de FLOWI ({a})', { a: fmt(auto) })}
        </button>
      )}
      <ConfirmDialog isOpen={ask} title={tr('Este valor lo calcula FLOWI')} confirmText={tr('Sí, corregirlo')} cancelText={tr('Cancelar')}
                     message={tr('Sale de lo que tienes registrado ({a}). Si lo cambias aquí, el cálculo usará tu valor en vez del de FLOWI, pero tus movimientos no cambian. Puedes volver al valor de FLOWI cuando quieras.', { a: fmt(auto) })}
                     onCancel={() => setAsk(false)} onConfirm={() => { setAsk(false); setEditing(true); }} />
    </div>
  );
}
