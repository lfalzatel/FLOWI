// Cálculo APROXIMADO del impuesto de renta de una persona natural residente en Colombia (Ley 2277 de 2022).
// Sigue la depuración de la cédula general paso a paso. Es una guía: no incluye anticipo, costos de
// capital, descuentos tributarios, factura electrónica ni las exenciones de las ganancias ocasionales.
import type { TaxYear } from '@/lib/taxSummary';
import type { TaxPrepData } from '@/lib/taxPrep';

// Tabla del artículo 241 del Estatuto Tributario (en UVT)
const TABLE: { from: number; rate: number; base: number }[] = [
  { from: 31000, rate: 0.39, base: 10352 },
  { from: 18970, rate: 0.37, base: 5901 },
  { from: 8670, rate: 0.35, base: 2296 },
  { from: 4100, rate: 0.33, base: 788 },
  { from: 1700, rate: 0.28, base: 116 },
  { from: 1090, rate: 0.19, base: 0 },
];
/** Impuesto en UVT para una renta líquida gravable en UVT (artículo 241). */
export function art241(baseUvt: number): number {
  for (const r of TABLE) if (baseUvt > r.from) return (baseUvt - r.from) * r.rate + r.base;
  return 0;
}

// Topes en UVT
const EXENTA_25_TOPE = 790;         // renta exenta laboral del 25 % (anual)
const LIMITE_40_TOPE = 1340;        // deducciones + rentas exentas (anual)
const DEPENDIENTE_10_TOPE = 384;    // 10 % de las rentas de trabajo por dependiente(s), hasta 32 UVT al mes
const DEPENDIENTE_ADICIONAL = 72;   // por dependiente, hasta 4, fuera del límite del 40 %
const PREPAGADA_TOPE = 192;         // 16 UVT al mes
const VIVIENDA_TOPE = 1200;         // 100 UVT al mes
const VOLUNTARIA_TOPE = 3800;       // pensión voluntaria / AFC, máximo 30 % del ingreso
const PENSION_EXENTA = 12000;       // 1.000 UVT al mes
const CESANTIAS_SALARIO_TOPE = 350; // con salario promedio de hasta 350 UVT al mes, las cesantías son exentas

export interface TaxStep { label: string; value: number; note?: string; kind?: 'add' | 'sub' | 'total' }
export interface TaxCalc {
  steps: TaxStep[];
  baseGravable: number;
  impuestoRenta: number;
  impuestoOcasional: number;
  impuestoTotal: number;
  retenciones: number;
  saldo: number;           // > 0: a pagar; < 0: saldo a favor
}

const round1000 = (n: number) => Math.round(n / 1000) * 1000; // la DIAN redondea al múltiplo de 1.000

export function estimateTax(y: TaxYear, p: TaxPrepData, helpful: Record<string, number>): TaxCalc {
  const U = y.uvt;
  const trabajo = y.byKind.trabajo;
  const capital = y.byKind.capital;
  const noLaboral = Math.max(0, y.byKind.no_laboral - y.businessCosts);
  const general = trabajo + capital + noLaboral;

  // Ingresos no constitutivos de renta: aportes obligatorios a salud y pensión
  const incrngo = Math.min(general, (p.salud || 0) + (p.pension || 0));
  const neto = general - incrngo;

  // Deducciones
  const dep = Math.max(0, Math.min(4, Math.floor(p.dependientes || 0)));
  const dedDependientes = dep > 0 ? Math.min(trabajo * 0.10, DEPENDIENTE_10_TOPE * U) : 0;
  const dedVivienda = Math.min(p.interesesVivienda || 0, VIVIENDA_TOPE * U);
  const dedPrepagada = Math.min(helpful['Medicina prepagada'] || 0, PREPAGADA_TOPE * U);
  const dedGmf = (helpful['4x1000'] || 0) * 0.5;
  const deducciones = dedDependientes + dedVivienda + dedPrepagada + dedGmf;

  // Rentas exentas
  const exVoluntaria = Math.min(helpful['Pensión voluntaria'] || 0, general * 0.30, VOLUNTARIA_TOPE * U);
  const salarioMes = trabajo / 12;
  const exCesantias = salarioMes <= CESANTIAS_SALARIO_TOPE * U ? y.cesantias : 0;
  const base25 = Math.max(0, trabajo - Math.min(trabajo, incrngo) - deducciones - exVoluntaria - exCesantias);
  const ex25 = Math.min(base25 * 0.25, EXENTA_25_TOPE * U);
  const exentas = exVoluntaria + exCesantias + ex25;

  // Límite del 40 % (y 1.340 UVT) para deducciones + exentas; el adicional por dependientes va aparte
  const limite = Math.min(neto * 0.40, LIMITE_40_TOPE * U);
  const beneficios = Math.min(deducciones + exentas, limite);
  const depAdicional = dep * DEPENDIENTE_ADICIONAL * U;
  const rlgGeneral = Math.max(0, neto - beneficios - depAdicional);

  // Pensiones (exentas hasta 1.000 UVT al mes) y dividendos (se suman a la base, simplificado)
  const pensionGravable = Math.max(0, y.byKind.pension - PENSION_EXENTA * U);
  const dividendos = y.byKind.dividendos;
  const baseGravable = rlgGeneral + pensionGravable + dividendos;
  const impuestoRenta = round1000(art241(baseGravable / U) * U);

  // Ganancias ocasionales: loterías y premios al 20 %, lo demás al 15 % (sin exenciones)
  const ocasional = y.byKind.ocasional;
  const impuestoOcasional = round1000(y.loteria * 0.20 + Math.max(0, ocasional - y.loteria) * 0.15);

  const impuestoTotal = impuestoRenta + impuestoOcasional;
  const retenciones = p.retenciones || 0;
  const saldo = impuestoTotal - retenciones;

  const steps: TaxStep[] = [
    { label: 'Ingresos de la cédula general', value: general, note: 'Trabajo, capital y no laborales (menos costos del negocio)', kind: 'add' },
    { label: 'Aportes obligatorios a salud y pensión', value: incrngo, note: 'No son renta', kind: 'sub' },
    { label: 'Renta líquida', value: neto, kind: 'total' },
    { label: 'Deducciones', value: deducciones, note: 'Dependientes, intereses de vivienda, prepagada, 50 % del 4x1000', kind: 'sub' },
    { label: 'Rentas exentas', value: exentas, note: '25 % laboral, cesantías, pensión voluntaria', kind: 'sub' },
    { label: 'Límite del 40 % aplicado', value: beneficios, note: 'Deducciones + exentas no pueden pasar del 40 % ni de 1.340 UVT', kind: 'total' },
    ...(depAdicional ? [{ label: 'Adicional por dependientes', value: depAdicional, note: '72 UVT por cada uno, hasta 4', kind: 'sub' as const }] : []),
    ...(pensionGravable ? [{ label: 'Pensión gravable', value: pensionGravable, note: 'Lo que pasa de 1.000 UVT al mes', kind: 'add' as const }] : []),
    ...(dividendos ? [{ label: 'Dividendos', value: dividendos, kind: 'add' as const }] : []),
    { label: 'Renta líquida gravable', value: baseGravable, note: `${Math.round(baseGravable / U).toLocaleString('es-CO')} UVT`, kind: 'total' },
    { label: 'Impuesto de renta (tabla del artículo 241)', value: impuestoRenta, kind: 'total' },
    ...(impuestoOcasional ? [{ label: 'Impuesto de ganancias ocasionales', value: impuestoOcasional, note: 'Loterías 20 %, lo demás 15 %', kind: 'add' as const }] : []),
    { label: 'Retenciones que ya te descontaron', value: retenciones, kind: 'sub' },
  ];
  return { steps, baseGravable, impuestoRenta, impuestoOcasional, impuestoTotal, retenciones, saldo };
}
