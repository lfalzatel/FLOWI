'use client';
import { getLocalDateString } from '@/lib/dateUtils';
import { currentLocale, tr } from '@/lib/i18n';
import { chip, fmt, hint, inputCls, labelCls, onlyNum } from './debtUtils';

// Seguro de vida deudor: "lo que va hoy" (FLOWI saca el %), % del saldo o valor fijo al mes.
// En un crédito de banco siempre está; entre personas se puede quitar.
export function InsuranceFields({ isBank, insurance, setInsurance, insuranceMode, setInsuranceMode, onRemove, vaPct, insMonth, debtDate }: {
  isBank: boolean;
  insurance: string;
  setInsurance: (v: string) => void;
  insuranceMode: 'fijo' | 'pct' | 'va';
  setInsuranceMode: (m: 'fijo' | 'pct' | 'va') => void;
  onRemove: () => void;
  vaPct: number | null;   // % mensual que sale de "lo que va hoy"
  insMonth: number;       // seguro de este mes, aproximado
  debtDate: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className={`${labelCls} !mb-0`} title={tr('Seguro de vida deudor que cobra el banco')}>{tr('Seguro de vida deudor')}</label>
        {!isBank && (
          <button type="button" onClick={onRemove} className="text-[10px] text-text-muted underline">{tr('Quitar')}</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1 mb-1.5">
        <button type="button" onClick={() => { setInsuranceMode('va'); setInsurance(''); }} className={chip(insuranceMode === 'va')}>{tr('Lo que va hoy $')}</button>
        <button type="button" onClick={() => { setInsuranceMode('pct'); setInsurance(''); }} className={chip(insuranceMode === 'pct')}>{tr('% del saldo')}</button>
        <button type="button" onClick={() => { setInsuranceMode('fijo'); setInsurance(''); }} className={chip(insuranceMode === 'fijo')}>{tr('Valor fijo al mes')}</button>
      </div>
      <input autoComplete="off" type="text" inputMode="decimal" value={insurance}
             onChange={(e) => setInsurance(insuranceMode === 'pct' ? e.target.value.replace(/[^0-9.,]/g, '').slice(0, 6) : onlyNum(e.target.value))}
             className={inputCls}
             placeholder={insuranceMode === 'va' ? 'Ej. 233 (lo que muestra el banco hoy)' : insuranceMode === 'pct' ? 'Ej. 0,143 (% mensual)' : 'Valor al mes, ej. 1000'} />
      <p className={hint}>
        {insuranceMode === 'va'
          ? (vaPct
              ? `Eso es un ${vaPct.toLocaleString(currentLocale())} % mensual del saldo: unos ${fmt(insMonth)} al mes, y baja a medida que se paga.`
              : tr('Escribe el seguro que el banco muestra hasta hoy; con la fecha de desembolso saco el % solo.'))
          : insuranceMode === 'pct'
            ? `Un % mensual de lo que se debe; baja a medida que se paga.${insMonth ? tr(' Este mes: unos {a}.', { a: fmt(insMonth) }) : ''}`
            : tr('El valor en pesos que cobra el banco cada mes por el seguro.')}
      </p>
      {insuranceMode === 'va' && debtDate === getLocalDateString() && (
        <p className={`${hint} text-amber-400`}>{tr('Pon primero la fecha de desembolso: con la de hoy no se puede calcular.')}</p>
      )}
    </div>
  );
}
