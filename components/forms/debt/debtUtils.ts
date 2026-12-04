import { Landmark, HandCoins, Handshake } from 'lucide-react';
import type { Debt } from '@/lib/firestore';
import { currentLocale, tr, lazyT } from '@/lib/i18n';

// Tres casos, cada uno con sus propios datos:
//  banco   → crédito de un banco: los mismos datos que muestra la app del banco
//  persona → me prestó una persona (yo debo)
//  preste  → yo presté (me deben)
export type Kind = 'banco' | 'persona' | 'preste';

export const KINDS: { id: Kind; label: string; sub: string; icon: any }[] = lazyT(() => [
  { id: 'banco',   label: tr('Crédito de banco'), sub: tr('Crediágil, libre inversión…'), icon: Landmark },
  { id: 'persona', label: tr('Me prestaron'),     sub: tr('Una persona'),                 icon: HandCoins },
  { id: 'preste',  label: tr('Presté plata'),     sub: tr('Me deben'),                    icon: Handshake },
]);

export const toEA = (monthly: number) => (Math.pow(1 + monthly / 100, 12) - 1) * 100;
export const toMonthly = (ea: number) => (Math.pow(1 + ea / 100, 1 / 12) - 1) * 100;
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const fmt = (n: number) => `$${Math.round(n).toLocaleString(currentLocale())}`;
export const onlyNum = (v: string) => v.replace(/[^0-9]/g, '');
export const decimal = (v: string) => { const x = v.replace(/[^0-9.,]/g, '').replace(',', '.'); return x.split('.').length > 2 ? null : x; };

export function kindOf(d: Debt): Kind {
  if (d.direction === 'me_deben') return 'preste';
  if (d.debtKind) return d.debtKind;
  return d.monthlyInsurance || d.insuranceRate || d.installment || d.termMonths ? 'banco' : 'persona';
}

// Estilos comunes del formulario de deudas
export const labelCls = `t-muted text-[11px] font-medium mb-1 block truncate`;
export const inputCls = `w-full bg-glass border py-2 px-3 text-text-primary placeholder-text-muted focus:outline-none disabled:opacity-75 text-sm focus:border-accent rounded-xl t-sq t-line-30 t-mono`;
export const dateCls = `${inputCls}`;
export const hint = 'text-[10px] text-text-muted leading-snug mt-1 normal-case';
export const chip = (on: boolean) => `px-2 py-0.5 text-[10px] font-semibold border rounded-full t-sq ${on ? 'border-accent bg-accent/15 text-accent' : 'border-glass-border text-text-secondary'}`;
