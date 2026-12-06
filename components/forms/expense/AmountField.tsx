'use client';
import { useEffect } from 'react';
import type { RefObject } from 'react';
import { CurrencySign } from '@/hooks/useCurrencySymbol';
import { cleanExpr, displayExpr, evalAmount, hasOperator } from '@/lib/amountExpr';
import { labelClass } from './styles';

// Monto: acepta cuentas (20000+3500) y muestra el resultado. En el celular no abre el teclado del sistema:
// se usa el teclado propio de FLOWI (AmountKeypad), así que el campo es de solo lectura y marca el paso.
export function AmountField({ boxRef, label, amount, setAmount, onTyped, isTouch, active, onActivate, onTap, fmt }: {
  boxRef: RefObject<HTMLDivElement>;
  label: string;
  amount: string;
  setAmount: (v: string) => void;
  onTyped: (v: string) => void;    // escrito con el teclado del computador
  isTouch: boolean;
  active: boolean;                  // es el paso que toca en el registro rápido
  onActivate: () => void;
  onTap: () => void;
  fmt: (n: number) => string;
}) {
  const amountHasOp = hasOperator(amount);
  // El número se achica cuando la cuenta es larga, para que quepa completa
  const amountLen = displayExpr(amount).length;
  const amountSize = amountLen > 26 ? 'text-base' : amountLen > 20 ? 'text-lg' : amountLen > 14 ? 'text-xl' : amountLen > 10 ? 'text-2xl' : 'text-3xl';
  // Si aun así no cabe, se muestra el final (lo último que se escribió)
  useEffect(() => {
    const el = document.getElementById('tx-amount') as HTMLInputElement | null;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth;
  }, [amount]);

  return (
    <div ref={boxRef}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor="tx-amount" className={labelClass}>{label}</label>
        {amountHasOp && (
          <span className="text-base font-bold text-accent normal-case tabular-nums">= {evalAmount(amount) !== null ? fmt(evalAmount(amount)!) : '…'}</span>
        )}
      </div>
      <div className="relative">
        <span className={`absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold t-sub`}><CurrencySign /></span>
        <input
          id="tx-amount"
          type="text"
          // En el celular se usa el teclado de FLOWI (con + − × ÷); en el computador se escribe normal
          inputMode={isTouch ? 'none' : 'decimal'}
          readOnly={isTouch}
          autoComplete="off"
          placeholder="0"
          value={isTouch ? displayExpr(amount) : amount}
          onFocus={() => { if (isTouch) onActivate(); }}
          onClick={() => { if (isTouch) onTap(); }}
          onChange={(e) => {
            if (isTouch) return;
            onTyped(cleanExpr(e.target.value)); // escrito a mano (con productos: ya no se suma solo)
          }}
          onBlur={() => { if (!isTouch && amountHasOp && evalAmount(amount) !== null) setAmount(String(evalAmount(amount))); }}
          className={`w-full bg-glass border py-2.5 pl-10 pr-4 font-bold ${amountSize} text-text-primary placeholder-text-muted focus:outline-none ${active ? 'border-accent' : ''} focus:border-accent rounded-xl t-sq t-line-30 t-mono`}
        />
      </div>

    </div>
  );
}
