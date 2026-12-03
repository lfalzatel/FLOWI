import { currentLang, currentLocale, inColombiaTz, type Lang } from '@/lib/i18n';

export const CURRENCIES = [
  { code: 'COP', name: 'Peso Colombiano', locale: 'es-CO' },
  { code: 'USD', name: 'Dólar Estadounidense', locale: 'en-US' },
  { code: 'EUR', name: 'Euro', locale: 'es-ES' },
  { code: 'MXN', name: 'Peso Mexicano', locale: 'es-MX' },
  { code: 'BRL', name: 'Real Brasileño', locale: 'pt-BR' },
  { code: 'ARS', name: 'Peso Argentino', locale: 'es-AR' },
  { code: 'CLP', name: 'Peso Chileno', locale: 'es-CL' },
  { code: 'PEN', name: 'Sol Peruano', locale: 'es-PE' },
  { code: 'GBP', name: 'Libra Esterlina', locale: 'en-GB' },
  { code: 'JPY', name: 'Yen Japonés', locale: 'ja-JP' },
  { code: 'CAD', name: 'Dólar Canadiense', locale: 'en-CA' },
  { code: 'AUD', name: 'Dólar Australiano', locale: 'en-AU' },
];

// Monedas que en la práctica no usan centavos (en Colombia nadie escribe 0,25 pesos)
const NO_CENTS = new Set(['COP', 'CLP', 'JPY', 'PYG', 'KRW', 'VND']);

/** Moneda inicial según el idioma: euros en España y Portugal, pesos colombianos en los demás. */
export function defaultCurrency(lang: Lang = currentLang()): string {
  if (inColombiaTz()) return 'COP'; // hora de Colombia: pesos aunque el celular esté en español de España
  return lang === 'es-ES' || lang === 'pt' ? 'EUR' : 'COP';
}

/** ¿Esta moneda usa centavos? (euro y dólar sí: "gasté 0,25 €") */
export function hasCents(currencyCode?: string): boolean {
  return !NO_CENTS.has(currencyCode || defaultCurrency());
}

/** Redondea a centavos. Todas las monedas aceptan decimales (gasolina por galón, precios por kilo…);
 *  en pesos los decimales solo se muestran cuando el valor los tiene (ver formatCurrency). */
export function roundMoney(amount: number, _currencyCode?: string): number {
  return Math.round(amount * 100) / 100;
}

/** ¿El valor tiene centavos escritos (como 4.500,50) y no es un promedio con muchos decimales? */
function hasWrittenCents(amount: number): boolean {
  const c = amount * 100;
  return Math.abs(c - Math.round(c)) < 1e-6 && Math.round(c) % 100 !== 0;
}

export function formatCurrency(amount: number, currencyCode?: string): string {
  const code = currencyCode || defaultCurrency();
  const currencyInfo = CURRENCIES.find(c => c.code === code) || CURRENCIES[0];

  // Los miles, decimales y posición del símbolo siguen el idioma activo de la app (es-CO, es-ES, en-US, pt-PT)
  return new Intl.NumberFormat(currentLocale(), {
    style: 'currency',
    currency: currencyInfo.code,
    currencyDisplay: 'narrowSymbol', // "$2,600,000" / "1.250,50 €" sin prefijos largos como "COP"
    // Pesos y monedas sin centavos: enteros, salvo que el valor tenga centavos escritos (4.500,50)
    ...(hasCents(currencyInfo.code) ? { maximumFractionDigits: 2 }
      : hasWrittenCents(amount) ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }),
  }).format(amount);
}

/** Símbolo corto de la moneda para los campos de dinero: "$", "€", "£", "R$", "¥". */
export function currencySymbol(currencyCode?: string): string {
  const code = currencyCode || defaultCurrency();
  try {
    const part = new Intl.NumberFormat(currentLocale(), { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency');
    return part?.value || '$';
  } catch { return '$'; }
}
