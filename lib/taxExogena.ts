// Reporte de información exógena de la DIAN → los documentos que la persona necesita para declarar.
// La persona descarga su reporte en MUISCA (PDF o Excel) y lo sube; se lee en el propio celular y cada
// fila (quién reportó, qué reportó y cuánto) se convierte en un certificado que hay que pedir.
// No se consulta la DIAN ni se usan claves: solo el archivo que la persona ya tiene.

export type ExoDoc =
  | 'cert220' | 'retencion' | 'bancos' | 'inversiones' | 'cesantias' | 'tarjeta' | 'creditos'
  | 'vivienda' | 'voluntaria' | 'prepagada' | 'bienes' | 'otro';

export interface ExoItem {
  doc: ExoDoc;
  entity: string;     // quién reportó (banco, empleador, fondo…)
  nit?: string;
  concept: string;    // lo que dice el reporte
  value: number;      // suma de lo reportado por esa entidad para ese documento
}

export const EXO_DOC_TITLES: Record<ExoDoc, { title: string; ask: string }> = {
  cert220: { title: 'Certificado de ingresos y retenciones (formulario 220)', ask: 'Pídelo a tu empleador o a quien te pagó el salario' },
  retencion: { title: 'Certificado de retención en la fuente', ask: 'Pídelo a quien te pagó honorarios, servicios o comisiones' },
  bancos: { title: 'Certificado bancario al 31 de diciembre', ask: 'Saldo, intereses y 4x1000: se descarga en la app o la página del banco' },
  inversiones: { title: 'Certificado de inversiones (CDT, fondos, acciones)', ask: 'Lo da la entidad donde tienes la inversión' },
  cesantias: { title: 'Certificado de cesantías', ask: 'Lo da tu fondo de cesantías' },
  tarjeta: { title: 'Certificado de la tarjeta de crédito', ask: 'Consumos del año y saldo al 31 de diciembre' },
  creditos: { title: 'Certificado de deuda al 31 de diciembre', ask: 'Saldo del crédito o préstamo; lo da la entidad' },
  vivienda: { title: 'Certificado de intereses de vivienda', ask: 'Intereses pagados del crédito hipotecario o leasing' },
  voluntaria: { title: 'Certificado de pensión voluntaria o AFC', ask: 'Aportes del año; lo da tu fondo o banco' },
  prepagada: { title: 'Certificado de medicina prepagada o póliza de salud', ask: 'Pagos del año; lo da tu prepagada' },
  bienes: { title: 'Valor de tu casa o vehículo', ask: 'Recibo del predial o del impuesto vehicular' },
  otro: { title: 'Certificado de lo que reportó esta entidad', ask: 'Pregúntale qué te reportó a la DIAN' },
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// De lo más específico a lo más general: la primera regla que coincide gana
const RULES: [ExoDoc, RegExp][] = [
  ['voluntaria', /pension(es)? voluntari|\bafc\b|\bavc\b|ahorro para el fomento|fomento a la construccion/],
  ['prepagada', /prepagad|plan(es)? complementari|poliza(s)? de salud/],
  ['vivienda', /vivienda|hipotec|leasing habitacional/],
  ['tarjeta', /tarjeta(s)? de credito|tarjeta credito|consumos? con tarjeta/],
  ['cesantias', /cesantia/],
  ['inversiones', /\bcdt\b|certificado(s)? de deposito|inversion|fiducia|fondo(s)? de inversion|carteras? colectiva|\bacciones\b|\btitulos\b|\bbonos\b|\bfic\b/], // \b: "abonos en cuenta" no es inversión
  ['cert220', /2276|rentas? de trabajo|pagos? laborales|salario|asalariad|pagos? a empleados|pensiones? de jubilacion|ingresos laborales/],
  ['retencion', /honorario|servicios|comision|arrendamiento|retencion(es)? en la fuente|retenciones practicadas|pagos? o abonos? en cuenta/],
  ['bancos', /cuenta(s)? (de )?ahorro|cuenta(s)? corriente|deposito(s)? de ahorro|ahorro|gravamen|4 ?x ?1000|consignacion|\b1019\b|intereses? (financieros|bancarios)/],
  ['creditos', /credito|prestamo|deuda|pasivo|cuentas? por pagar|obligacion(es)? financiera|cartera/],
  ['bienes', /vehiculo|placa|predio|inmueble|catastr|automotor/],
];

/** Qué documento pide lo que reportó la entidad (por el concepto y el nombre de quien reporta). */
export function classifyConcept(concept: string, entity = ''): ExoDoc {
  const c = norm(concept);
  for (const [doc, re] of RULES) if (re.test(c)) return doc;
  const e = norm(entity);
  if (/fondo de cesantias/.test(e)) return 'cesantias';
  if (/prepagad|medicina/.test(e)) return 'prepagada';
  if (/\bbanco|bancolombia|davivienda|nequi|daviplata|bbva|scotiabank|itau|av villas|colpatria|banco de bogota|occidente|popular|caja social|cooperativa|financiera|lulo|nu colombia|\bnu\b/.test(e)) return 'bancos';
  return 'otro';
}

// NIT: con puntos o dígito de verificación (900.123.456-7, 860034313-7), o solo números en la primera columna
const NIT_RE = /^\d{3}\.\d{3}\.\d{3}(-\d)?$|^\d{6,10}-\d$/;
const NIT_PLAIN_RE = /^\d{6,10}$/;
const MONEY_RE = /^\$?\s*-?\d{1,3}([.,]\d{3})+([.,]\d{1,2})?$|^\$?\s*-?\d{4,}([.,]\d{1,2})?$/;
const ENTITY_RE = /\b(s\.?\s?a\.?\s?s?\.?|ltda|banco|bancolombia|davivienda|nequi|bbva|fondo|fiduciaria|cooperativa|compania|corporacion|e\.?s\.?p|seguros|porvenir|proteccion|colfondos|skandia|colpensiones|financiera|universidad|alcaldia|ministerio|caja)\b/i;
const FORMAT_RE = /^(formato\s*)?\d{4}$/i; // 1001, 2276… (código del formato)

/** "1.234.567" | "1,234,567.00" | "1234567" → pesos (los centavos se ignoran). */
export function parseMoney(s: string): number {
  let t = s.replace(/[$\s]/g, '');
  const neg = t.startsWith('-');
  t = t.replace(/^-/, '');
  // Centavos al final (",00" o ".50") se quitan; luego cualquier separador de miles
  t = t.replace(/[.,]\d{1,2}$/, '');
  const n = Number(t.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : 0;
}

const isNumberish = (s: string) => /^[\d$.,\s-]+$/.test(s);

/** Una fila del reporte → entidad, NIT, concepto y valor (o null si no es una fila con datos). */
export function readRow(cells: unknown[]): { entity: string; nit?: string; concept: string; value: number } | null {
  const strs = cells.map(c => (c == null ? '' : String(c).trim())).filter(Boolean);
  if (!strs.length) return null;
  let nit: string | undefined;
  let value = 0;
  const texts: string[] = [];
  strs.forEach((s, i) => {
    const t = s.replace(/\s/g, '');
    if (!nit && (NIT_RE.test(t) || (i === 0 && NIT_PLAIN_RE.test(t)))) { nit = s; return; }
    if (FORMAT_RE.test(t)) { texts.push(s); return; }
    if (MONEY_RE.test(s)) { const n = parseMoney(s); if (Math.abs(n) > Math.abs(value)) value = n; return; }
    if (isNumberish(s)) return;
    texts.push(s);
  });
  if (!texts.length) return null;
  // Entidad: el texto que parece razón social; si no hay, el primero
  const entityIdx = Math.max(0, texts.findIndex(t => ENTITY_RE.test(t)));
  const entity = texts[entityIdx];
  const concept = texts.filter((_, i) => i !== entityIdx).join(' · ') || entity;
  return { entity, nit, concept, value };
}

const HEADER_WORDS = /^(nit|razon social|nombre|informante|concepto|valor|formato|tipo|descripcion|identificacion|numero)$/;

/**
 * Tabla del reporte (filas de PDF o Excel) → documentos por entidad. Se juntan las filas de la misma
 * entidad que piden el mismo documento (p. ej. saldo e intereses de la misma cuenta).
 */
export function exogenaDocs(table: unknown[][]): ExoItem[] {
  const out = new Map<string, ExoItem>();
  let pendingEntity: { entity: string; nit?: string } | null = null;
  for (const row of table) {
    const cells = row.map(c => (c == null ? '' : String(c).trim())).filter(Boolean);
    if (!cells.length) continue;
    if (cells.every(c => HEADER_WORDS.test(norm(c)))) continue; // encabezado
    const r = readRow(cells);
    if (!r || /^(sub)?total/.test(norm(r.entity))) continue;
    // Una fila sin valor que solo trae la entidad (el PDF parte la fila en dos): se usa para la siguiente
    if (!r.value && ENTITY_RE.test(r.entity) && r.concept === r.entity) { pendingEntity = { entity: r.entity, nit: r.nit }; continue; }
    if (!r.value) continue;
    let { entity, nit } = r;
    if (pendingEntity && !ENTITY_RE.test(entity)) { entity = pendingEntity.entity; nit = nit || pendingEntity.nit; }
    pendingEntity = null;
    const doc = classifyConcept(r.concept === entity ? '' : r.concept, entity);
    const key = `${doc}|${norm(nit || entity)}`;
    const prev = out.get(key);
    if (prev) { prev.value += Math.abs(r.value); if (!prev.concept.includes(r.concept)) prev.concept = `${prev.concept} · ${r.concept}`.slice(0, 160); }
    // sin "nit: undefined": Firestore no guarda valores undefined
    else out.set(key, { doc, entity: entity.slice(0, 80), ...(nit ? { nit } : {}), concept: r.concept.slice(0, 160), value: Math.abs(r.value) });
  }
  const order = Object.keys(EXO_DOC_TITLES);
  return Array.from(out.values()).sort((a, b) => order.indexOf(a.doc) - order.indexOf(b.doc) || b.value - a.value);
}

/** Id del documento en la lista de "listos" (users.taxPrep[año].docs). */
export const exoDocId = (it: ExoItem) => `exo:${it.doc}:${norm(it.nit || it.entity).replace(/[^a-z0-9]/g, '').slice(0, 30)}`;
