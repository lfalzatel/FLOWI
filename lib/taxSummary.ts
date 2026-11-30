// "Así va tu declaración de renta" (Colombia): agrupa los ingresos del año por cédula de la DIAN (tipo de
// renta de cada categoría, lib/categories.ts → tax) y compara con los topes que obligan a declarar.
// Es una guía con lo registrado en FLOWI: no reemplaza a un contador ni a la DIAN.
import { BASE_CATEGORY_DEFS, normalizeText, type TaxKind } from '@/lib/categories';
import type { Transaction } from '@/lib/firestore';
import { isBusinessTx } from '@/lib/business';

// Valor de la UVT de cada año gravable (resoluciones de la DIAN). 2026: Resolución 000238 de 2025.
export const UVT: Record<number, number> = { 2023: 42412, 2024: 47065, 2025: 49799, 2026: 52374 };
/** UVT del año (si aún no está en la tabla, la del último año conocido). */
export function uvtOf(year: number): number {
  if (UVT[year]) return UVT[year];
  const known = Object.keys(UVT).map(Number).sort((a, b) => a - b);
  return UVT[year < known[0] ? known[0] : known[known.length - 1]];
}

// Topes para personas naturales residentes (en UVT del año gravable)
export const TOPE_INGRESOS_UVT = 1400;
export const TOPE_CONSUMOS_UVT = 1400;
export const TOPE_PATRIMONIO_UVT = 4500;

export const TAX_LABELS: Record<TaxKind, string> = {
  trabajo: 'Rentas de trabajo',
  capital: 'Rentas de capital',
  no_laboral: 'Rentas no laborales',
  pension: 'Pensiones',
  dividendos: 'Dividendos y participaciones',
  ocasional: 'Ganancias ocasionales',
  no_renta: 'No son ingreso (préstamos, reembolsos…)',
};
export const TAX_ORDER: TaxKind[] = ['trabajo', 'capital', 'no_laboral', 'pension', 'dividendos', 'ocasional', 'no_renta'];

// Gastos que pueden servir como beneficio tributario (se muestran como ayuda; el contador decide)
export const HELPFUL_EXPENSES: { label: string; note: string }[] = [
  { label: 'Medicina prepagada', note: 'Deducible hasta 16 UVT al mes' },
  { label: 'Pensión voluntaria', note: 'Puede ser renta exenta (con topes)' },
  { label: '4x1000', note: 'El 50 % es deducible si tienes el certificado del banco' },
  { label: 'Intereses', note: 'Los de crédito de vivienda son deducibles (hasta 100 UVT al mes)' },
  { label: 'Hijos', note: 'Dependientes: hasta 72 UVT al año cada uno' },
];

const TAX_BY_LABEL = new Map(BASE_CATEGORY_DEFS.filter(c => c.type === 'ingreso').map(c => [normalizeText(c.label), c.tax || 'no_laboral']));
/** Cédula de un ingreso por su categoría (las personalizadas cuentan como rentas no laborales). */
export function taxKindOf(category: string): TaxKind {
  return (TAX_BY_LABEL.get(normalizeText(category || '')) as TaxKind) || 'no_laboral';
}

export interface TaxYear {
  year: number;
  uvt: number;
  byKind: Record<TaxKind, number>;
  incomeGross: number;     // ingresos brutos (todo menos lo que no es renta)
  spending: number;        // compras y consumos del año
  helpful: { label: string; note: string; amount: number }[];
  topeIngresos: number;
  topeConsumos: number;
  topePatrimonio: number;
  mustFile: boolean;       // por ingresos o consumos (el patrimonio no lo calcula FLOWI)
  cesantias: number;       // cesantías e intereses de cesantías (pueden ser renta exenta)
  loteria: number;         // premios y loterías (ganancia ocasional al 20 %)
  businessCosts: number;   // costos del negocio del año (se restan de las rentas no laborales)
}

const toDate = (v: any): Date => (v?.toDate ? v.toDate() : new Date(v));

export function taxYear(transactions: Transaction[], year: number): TaxYear {
  const byKind = Object.fromEntries(TAX_ORDER.map(k => [k, 0])) as Record<TaxKind, number>;
  let spending = 0, cesantias = 0, loteria = 0, businessCosts = 0;
  const helpful = HELPFUL_EXPENSES.map(h => ({ ...h, amount: 0 }));
  const helpKey = new Map(helpful.map((h, i) => [normalizeText(h.label), i]));
  for (const t of transactions) {
    if (toDate(t.date).getFullYear() !== year) continue;
    const amount = Number(t.amount) || 0;
    const cat = normalizeText(t.category || '');
    if (t.type === 'ingreso') {
      byKind[taxKindOf(t.category)] += amount;
      if (cat === 'cesantias' || cat === 'intereses de cesantias') cesantias += amount;
      if (cat === 'premio / loteria') loteria += amount;
    } else if (t.type === 'gasto') {
      spending += amount;
      if (isBusinessTx(t)) businessCosts += amount;
      const i = helpKey.get(normalizeText(t.category || ''));
      if (i !== undefined) helpful[i].amount += amount;
    }
  }
  const uvt = uvtOf(year);
  const incomeGross = TAX_ORDER.filter(k => k !== 'no_renta').reduce((s, k) => s + byKind[k], 0);
  const topeIngresos = TOPE_INGRESOS_UVT * uvt;
  const topeConsumos = TOPE_CONSUMOS_UVT * uvt;
  return {
    year, uvt, byKind, incomeGross, spending, helpful,
    topeIngresos, topeConsumos, topePatrimonio: TOPE_PATRIMONIO_UVT * uvt,
    mustFile: incomeGross >= topeIngresos || spending >= topeConsumos,
    cesantias, loteria, businessCosts,
  };
}
