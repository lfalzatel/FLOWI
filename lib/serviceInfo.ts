// Expediente de cada servicio (botón «i» de las tarjetas de Servicios): qué hace, cómo se usa en
// 3 pasos y, si aplica, qué trae el plan gratis. Los textos van en español y se traducen con tr()
// (sus versiones en inglés y portugués están en lib/i18n-en.ts y lib/i18n-pt.ts).
export interface ServiceInfo {
  what: string;
  steps: [string, string, string];
  plan?: string;
}

export const SERVICE_INFO: Record<string, ServiceInfo> = {
  cuentas: {
    what: 'Junta en un solo lugar la plata de cada banco, billetera y efectivo, y te muestra tu patrimonio de hoy.',
    steps: ['Crea tus cuentas: banco, Nequi, efectivo…', 'Al anotar un gasto o ingreso, elige de qué cuenta salió', 'Usa Mover plata y Ajustar saldo para que cuadre con tu banco'],
    plan: 'Cuentas ilimitadas, también en el plan gratis.',
  },
  hormiga: {
    what: 'Encuentra los gastos pequeños que se repiten, como el café o las suscripciones, y cuánto te cuestan al año.',
    steps: ['Anota tus gastos como siempre', 'FLOWI busca lo que se repite', 'Mira cuánto suma al año y decide qué recortar'],
  },
  amigos: {
    what: 'Busca a tus amigos en FLOWI, chatea con ellos y compartan gastos sin enredos.',
    steps: ['Busca por nombre o @usuario', 'Envía la solicitud o invítalos por WhatsApp', 'Comparte un gasto y cada uno ve lo que le toca'],
  },
  recordatorios: {
    what: 'Avisos para tus citas, fechas importantes, tareas y los pagos fijos del mes.',
    steps: ['Crea el recordatorio o díctalo', 'Elige el día y si se repite', 'FLOWI te avisa a tiempo'],
    plan: 'Recordatorios ilimitados, también en el plan gratis.',
  },
  calendario: {
    what: 'Ve día por día cuánta plata tendrías, con tus pagos e ingresos esperados, para saber si te alcanza hasta fin de mes.',
    steps: ['Ten tus cuentas y recordatorios de pago al día', 'Mira el mes, la semana o el día', 'Revisa los días en que la plata se pone justa'],
  },
  resumen: {
    what: 'Qué pasó en el mes: cuánto entró, cuánto salió y en qué se te fue la plata.',
    steps: ['Elige el mes que quieres ver', 'Revisa las categorías que más pesan', 'Compara con los meses anteriores'],
  },
  presupuestos: {
    what: 'Pon un tope de gasto por categoría, o usa la regla 50/30/20, y mira cuánto te queda.',
    steps: ['Define cuánto quieres gastar en cada categoría', 'Anota tus gastos como siempre', 'Revisa las barras: verde va bien, roja se pasó'],
  },
  metas: {
    what: 'Ahorra para algo concreto, como un viaje, una moto o un fondo de emergencias, y mira cuánto te falta.',
    steps: ['Crea la meta con su valor y fecha', 'Registra cada ahorro que hagas', 'Mira el avance y cuánto te falta'],
    plan: 'El plan gratis incluye 2 metas; con Premium, todas las que quieras.',
  },
  inversiones: {
    what: 'Lleva lo que tienes en CDT, cajitas, fondos y pensión, y mira cómo crece tu plata.',
    steps: ['Agrega la inversión con su tasa y fecha', 'Registra depósitos y retiros', 'Al vencer, el capital vuelve a tu cuenta'],
    plan: 'El plan gratis incluye 2 inversiones; con Premium, todas las que quieras.',
  },
  negocio: {
    what: 'Tus ventas, costos y ganancia aparte de tu plata personal, con productos, inventario, fiados, entregas y Excel.',
    steps: ['Crea tu negocio y agrega tus productos', 'Registra cada venta, de contado o fiada', 'Mira tu ganancia y descarga el Excel'],
    plan: 'Gratis: 1 negocio con 10 productos. Con Premium, hasta 3 negocios y productos sin límite.',
  },
  renta: {
    what: 'Te dice si te toca declarar renta y ordena tus ingresos y documentos como los pide la DIAN.',
    steps: ['Revisa si pasas los topes de ingresos y consumos', 'Corrige los valores que no cuadren', 'Junta los documentos que te piden'],
    plan: 'Gratis: saber si te toca declarar. Con Premium, el detalle y los beneficios tributarios.',
  },
  productos: {
    what: 'Cuánto gastas en cada producto, como huevos, cerveza o gasolina, y si subió de precio.',
    steps: ['Escanea tus recibos', 'Mira los productos que más compras', 'Mira cuánto se te va y cómo cambió el precio'],
  },
  recibos: {
    what: 'Tus compras escaneadas o escritas a mano, con todos sus productos y precios.',
    steps: ['Toma la foto del recibo', 'FLOWI lee los productos y los clasifica', 'Revisa o corrige el detalle cuando quieras'],
    plan: 'El plan gratis lee 3 recibos al día; con Premium, muchos más.',
  },
  importar: {
    what: 'Sube el extracto del banco en Excel, CSV o PDF y registra todos los movimientos de una vez.',
    steps: ['Descarga el extracto desde tu banco', 'Súbelo y revisa las columnas', 'FLOWI marca los repetidos y guarda el resto'],
  },
  notas: {
    what: 'Guarda datos que no quieres olvidar: números de cuenta, claves de la casa, listas…',
    steps: ['Crea una nota', 'Escribe lo que quieras guardar', 'Encuéntrala cuando la necesites'],
    plan: 'Notas ilimitadas, también en el plan gratis.',
  },
  compartidos: {
    what: 'Quién te debe y a quién le debes por los gastos compartidos, y cobra por WhatsApp.',
    steps: ['Marca un gasto como compartido', 'Elige con quién y cuánto le toca a cada uno', 'Cobra por WhatsApp y marca cuando te paguen'],
  },
};

// Color de cada tarjeta (el mismo de su ícono) en hexadecimal, para el brillo neón y el expediente
const HEX: Record<string, string> = {
  lime: '#84cc16', rose: '#f43f5e', cyan: '#06b6d4', pink: '#ec4899', sky: '#0ea5e9', amber: '#f59e0b',
  purple: '#a855f7', violet: '#8b5cf6', slate: '#94a3b8', emerald: '#10b981', teal: '#14b8a6', orange: '#f97316', blue: '#3b82f6', gray: '#9ca3af',
};
export function serviceHex(color: string): string {
  const m = color.match(/text-([a-z]+)-\d+/);
  return (m && HEX[m[1]]) || '#22d3ee';
}

// La primera vez que se toca un servicio nuevo se abre su expediente (se recuerda en este celular)
const SEEN_KEY = 'flowi-svc-info-seen';
export function infoSeen(id: string): boolean {
  try { return (JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') as string[]).includes(id); } catch { return true; }
}
export function markInfoSeen(id: string) {
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') as string[];
    if (!list.includes(id)) localStorage.setItem(SEEN_KEY, JSON.stringify([...list, id]));
  } catch { /* sin almacenamiento */ }
}
