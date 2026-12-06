'use client';
import { useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { CURRENCIES } from '@/lib/format';
import { COMMON_FOREIGN, convertAmount, formatForeign, getRate, parseRate } from '@/lib/fx';
import { labelClass } from './styles';

// Lo que la persona escribe cuando pagó (o le pagaron) en otra moneda
export interface ForeignDraft {
  currency: string; // USD
  amount: string;   // "100" o "12,99" (como lo escribió)
  rate: string;     // "4.123,45": tasa del día o la que cobró el banco
}

// "Pagué en otra moneda": se escoge la moneda, se escribe el valor y el monto se llena solo en la moneda
// de la persona con la tasa del día (que se puede cambiar). El gasto se guarda en su moneda; el valor
// original queda aparte para mostrarlo en la lista.
export function ForeignAmountBox({ foreign, setForeign, homeCurrency, cents, type, onConverted }: {
  foreign: ForeignDraft | null;
  setForeign: (f: ForeignDraft | null) => void;
  homeCurrency: string;
  cents: boolean;
  type: 'gasto' | 'ingreso';
  onConverted: (amount: number) => void; // nuevo monto en la moneda de la persona
}) {
  const { t, locale } = useT();
  const [rateInfo, setRateInfo] = useState<{ at: number; stale: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [noRate, setNoRate] = useState(false);
  // La tasa no es la del día (la escribió la persona o es la guardada al editar) hasta que se traiga una
  const [rateTouched, setRateTouched] = useState(true);
  const reqRef = useRef(0);
  // Lo último escrito: la tasa llega de internet después y no debe borrar el valor que se escribió mientras tanto
  const latest = useRef(foreign);
  latest.current = foreign;

  const options = [
    ...COMMON_FOREIGN,
    ...CURRENCIES.map(c => c.code).filter(c => !COMMON_FOREIGN.includes(c)),
  ].filter(c => c !== homeCurrency);

  // Siempre 2 o 4 decimales: con 3 ("0,857") se confundiría con miles al leerla de nuevo
  const fmtRate = (r: number) => { const d = r < 10 ? 4 : 2; return new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d }).format(r); };

  const convert = (f: ForeignDraft) => {
    const a = parseRate(f.amount);
    const r = parseRate(f.rate);
    if (a && r) onConverted(convertAmount(a, r, cents));
  };

  // Al escoger la moneda se busca la tasa del día (si la persona no escribió una a mano)
  const loadRate = async (currency: string) => {
    const id = ++reqRef.current;
    setLoading(true); setNoRate(false);
    const fx = await getRate(currency, homeCurrency);
    if (id !== reqRef.current) return;
    setLoading(false);
    if (!fx) { setNoRate(true); setRateInfo(null); return; }
    setRateInfo({ at: fx.at, stale: fx.stale });
    setRateTouched(false);
    const next = { ...(latest.current || { amount: '' }), currency, rate: fmtRate(fx.rate) };
    setForeign(next);
    convert(next);
  };

  if (!foreign) {
    return (
      <button type="button" data-tour="exp-foreign"
              onClick={() => { const f = { currency: options[0], amount: '', rate: '' }; setForeign(f); latest.current = f; setRateTouched(false); loadRate(f.currency); }}
              className="text-xs font-semibold text-accent hover:underline -mt-2">
        💱 {type === 'ingreso' ? t('Me pagaron en otra moneda') : t('Pagué en otra moneda')}
      </button>
    );
  }

  const update = (patch: Partial<ForeignDraft>) => {
    const next = { ...foreign, ...patch };
    setForeign(next);
    latest.current = next;
    convert(next);
  };

  return (
    <div className="rounded-xl border t-line-30 bg-glass p-3 space-y-2.5 -mt-1" data-tour="exp-foreign-box">
      <div className="flex items-center justify-between gap-2">
        <span className={labelClass}>💱 {type === 'ingreso' ? t('Me pagaron en otra moneda') : t('Pagué en otra moneda')}</span>
        <button type="button" onClick={() => { reqRef.current++; setForeign(null); }} className="text-xs t-sub hover:underline">{t('Quitar')}</button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {options.map(c => (
          <button key={c} type="button" aria-pressed={foreign.currency === c}
                  onClick={() => { const next = { ...foreign, currency: c }; setForeign(next); latest.current = next; setRateTouched(false); loadRate(c); }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${foreign.currency === c ? 'border-accent text-accent' : 't-line-30 t-sub'}`}>
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] t-sub">{t('Valor en {c}', { c: foreign.currency })}</span>
          <input id="tx-foreign-amount" type="text" inputMode="decimal" autoComplete="off" placeholder="0"
                 value={foreign.amount} onChange={(e) => update({ amount: e.target.value })}
                 className="w-full bg-glass border py-2 px-3 font-bold text-text-primary placeholder-text-muted focus:outline-none focus:border-accent rounded-xl t-sq t-line-30 t-mono" />
        </label>
        <label className="block">
          <span className="text-[11px] t-sub">{t('1 {c} =', { c: foreign.currency })} {homeCurrency}</span>
          <input id="tx-foreign-rate" type="text" inputMode="decimal" autoComplete="off" placeholder={loading ? '…' : '0'}
                 value={foreign.rate} onChange={(e) => { reqRef.current++; setLoading(false); setRateTouched(true); update({ rate: e.target.value }); }}
                 className="w-full bg-glass border py-2 px-3 font-bold text-text-primary placeholder-text-muted focus:outline-none focus:border-accent rounded-xl t-sq t-line-30 t-mono" />
        </label>
      </div>

      <p className="text-[11px] t-sub leading-snug">
        {loading ? t('Buscando la tasa de hoy…')
          : noRate ? t('No se pudo traer la tasa (sin internet). Escríbela tú.')
          : rateTouched ? t('Esta es la tasa que se usará.')
          : rateInfo?.stale ? t('Sin internet: es la última tasa guardada ({d}). Puedes cambiarla.', { d: new Date(rateInfo.at).toLocaleDateString(locale) })
          : t('Tasa de hoy. Si tu banco cobró otra, cámbiala aquí.')}
        {parseRate(foreign.amount) ? ` · ${formatForeign(parseRate(foreign.amount)!, foreign.currency, locale)}` : ''}
      </p>
      <p className="text-[10px] t-sub opacity-70">
        <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer" className="hover:underline">{t('Tasas: ExchangeRate-API')}</a>
      </p>
    </div>
  );
}
