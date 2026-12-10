// "Prepara tu declaración" (Colombia): lista de documentos, patrimonio al 31 de diciembre, retenciones y
// aportes, y un reporte para el contador. Lo que la persona escribe se guarda en su perfil:
// users/{uid}.taxPrep[año] = { docs, retenciones, salud, pension, casa, vehiculo, otrosBienes, otrasDeudas }.
import type { TaxYear } from '@/lib/taxSummary';
import type { TaxCalc } from '@/lib/taxCalc';
import type { ExoItem } from '@/lib/taxExogena';
import { TAX_LABELS, TAX_ORDER, TOPE_PATRIMONIO_UVT } from '@/lib/taxSummary';

export interface TaxPrepData {
  docs?: string[];
  retenciones?: number;  // retención en la fuente que ya te descontaron (certificado 220, cuentas de cobro)
  salud?: number;        // aportes obligatorios a salud
  pension?: number;      // aportes obligatorios a pensión
  casa?: number;         // avalúo catastral o valor fiscal de la casa o apartamento
  vehiculo?: number;     // valor del vehículo (tabla del Ministerio de Transporte)
  otrosBienes?: number;
  otrasDeudas?: number;  // deudas que no están registradas en FLOWI
  dependientes?: number; // hijos u otros dependientes (para el cálculo del impuesto)
  interesesVivienda?: number; // intereses del crédito de vivienda del año (certificado del banco)
  // Lista de certificados sacada del reporte de información exógena de la DIAN (lib/taxExogena.ts)
  exogena?: ExoItem[] | null;
  // Archivos cargados por documento: id del documento → fotos (fl_receipt_photos; un PDF se guarda página por página)
  files?: Record<string, string[]>;
  // Valores que calcula FLOWI y la persona corrigió a mano (p. ej. con lo que dice el certificado).
  // Claves: 'tax:<cédula>', 'help:<gasto>', 'biz:costs', 'pat:assets', 'pat:debts'
  overrides?: Record<string, number>;
}

/** Cambia en el año los valores que la persona corrigió a mano (y recalcula ingresos brutos y topes). */
export function applyOverrides(y: TaxYear, ov: Record<string, number> = {}): TaxYear {
  if (!Object.keys(ov).length) return y;
  const byKind = { ...y.byKind };
  for (const k of Object.keys(byKind) as (keyof typeof byKind)[]) if (ov[`tax:${k}`] !== undefined) byKind[k] = ov[`tax:${k}`];
  const helpful = y.helpful.map(h => (ov[`help:${h.label}`] !== undefined ? { ...h, amount: ov[`help:${h.label}`] } : h));
  const businessCosts = ov['biz:costs'] ?? y.businessCosts;
  const incomeGross = TAX_ORDER.filter(k => k !== 'no_renta').reduce((s, k) => s + byKind[k], 0);
  return { ...y, byKind, helpful, businessCosts, incomeGross, mustFile: incomeGross >= y.topeIngresos || y.spending >= y.topeConsumos };
}

export const TAX_DOCS: { id: string; title: string; from: string }[] = [
  { id: 'cert220', title: 'Certificado de ingresos y retenciones (formulario 220)', from: 'Lo da tu empleador o quien te pagó' },
  { id: 'exogena', title: 'Información exógena', from: 'En la página de la DIAN (MUISCA): todo lo que reportaron de ti' },
  { id: 'bancos', title: 'Certificados bancarios al 31 de diciembre', from: 'Cada banco: saldos, intereses y 4x1000' },
  { id: 'creditos', title: 'Certificados de deudas al 31 de diciembre', from: 'Créditos, tarjetas e hipoteca' },
  { id: 'bienes', title: 'Valor de tus bienes', from: 'Predial de la casa e impuesto del vehículo' },
  { id: 'voluntaria', title: 'Certificado de pensión voluntaria o AFC', from: 'Tu fondo de pensiones o banco' },
  { id: 'prepagada', title: 'Certificado de medicina prepagada', from: 'Tu prepagada o póliza de salud' },
  { id: 'vivienda', title: 'Certificado de intereses de vivienda', from: 'El banco de tu crédito hipotecario o leasing' },
  { id: 'dependientes', title: 'Documentos de tus dependientes', from: 'Registro civil, certificado de estudio' },
  { id: 'rut', title: 'RUT actualizado', from: 'En la página de la DIAN' },
  { id: 'borrador', title: 'Revisa el borrador que prepara la DIAN', from: 'En MUISCA, antes de presentar' },
];

export interface Patrimony {
  flowiAssets: number;   // cuentas, inversiones y lo que te deben (FLOWI)
  flowiDebts: number;    // tarjetas y deudas (FLOWI)
  bienes: number;        // casa, vehículo y otros (lo que escribe la persona)
  bruto: number;
  deudas: number;
  liquido: number;
  tope: number;
  overTope: boolean;
}

export function patrimony(flowiAssets: number, flowiDebts: number, p: TaxPrepData, uvt: number): Patrimony {
  const bienes = (p.casa || 0) + (p.vehiculo || 0) + (p.otrosBienes || 0);
  const bruto = flowiAssets + bienes;
  const deudas = flowiDebts + (p.otrasDeudas || 0);
  const tope = TOPE_PATRIMONIO_UVT * uvt;
  return { flowiAssets, flowiDebts, bienes, bruto, deudas, liquido: bruto - deudas, tope, overTope: bruto > tope };
}

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Reporte para el contador en CSV (se abre en Excel). tr traduce los textos fijos. */
export function accountantCsv(y: TaxYear, pat: Patrimony, p: TaxPrepData, name: string, tr: (s: string) => string, calc?: TaxCalc): string {
  const rows: unknown[][] = [
    [tr('Reporte para la declaración de renta'), `${tr('Año gravable')} ${y.year}`],
    [tr('Persona'), name],
    [tr('UVT del año'), y.uvt],
    [tr('Hecho con FLOWI: es una guía con lo registrado; confírmalo con los certificados.')],
    [],
    [tr('Ingresos por cédula'), tr('Valor')],
    ...TAX_ORDER.map(k => [tr(TAX_LABELS[k]), Math.round(y.byKind[k])]),
    [tr('Ingresos brutos'), Math.round(y.incomeGross)],
    [],
    [tr('Retenciones y aportes'), tr('Valor')],
    [tr('Retención en la fuente'), p.retenciones || 0],
    [tr('Aportes obligatorios a salud'), p.salud || 0],
    [tr('Aportes obligatorios a pensión'), p.pension || 0],
    [],
    [tr('Patrimonio al 31 de diciembre'), tr('Valor')],
    [tr('Cuentas, inversiones y lo que te deben (FLOWI)'), Math.round(pat.flowiAssets)],
    [tr('Casa o apartamento'), p.casa || 0],
    [tr('Vehículo'), p.vehiculo || 0],
    [tr('Otros bienes'), p.otrosBienes || 0],
    [tr('Patrimonio bruto'), Math.round(pat.bruto)],
    [tr('Deudas (FLOWI)'), Math.round(pat.flowiDebts)],
    [tr('Otras deudas'), p.otrasDeudas || 0],
    [tr('Patrimonio líquido'), Math.round(pat.liquido)],
    [],
    [tr('Gastos que pueden servir'), tr('Valor'), tr('Nota')],
    ...y.helpful.map(h => [tr(h.label), Math.round(h.amount), tr(h.note)]),
    [tr('Compras y consumos del año'), Math.round(y.spending)],
    ...(calc ? [
      [],
      [tr('Cálculo aproximado del impuesto'), tr('Valor'), tr('Nota')],
      ...calc.steps.map(st => [tr(st.label), Math.round(st.value), st.note ? tr(st.note) : '']),
      [calc.saldo >= 0 ? tr('Saldo a pagar (aprox.)') : tr('Saldo a favor (aprox.)'), Math.round(Math.abs(calc.saldo))],
    ] : []),
  ];
  // ";" y BOM para que Excel en español lo abra bien con tildes
  return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
