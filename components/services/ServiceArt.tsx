'use client';
import { useEffect, useRef, useState } from 'react';

// Ilustraciones animadas propias de cada servicio y de cada opción de Configuración (estilo de las
// tarjetas de «El código de la mosca»): cada una cuenta lo que hace. Se dibujan con el color de su
// tarjeta (currentColor) y solo se mueven mientras se ven en pantalla; con Animaciones suaves o
// apagadas (FLOWI las pone suaves solo en celulares sencillos o en ahorro de batería), o con
// «reducir movimiento», se quedan quietas. Animaciones en app/ui-kit.css (.sart-*, .sa-*).
// Las de Configuración llevan el prefijo «cfg-».
const d = (s: string) => ({ animationDelay: s });
const o = (x: string) => ({ transformOrigin: x });

const ART: Record<string, JSX.Element> = {
  // ── Servicios ──
  // Cuentas y patrimonio: caen monedas en la billetera
  cuentas: (
    <>
      <circle className="sa-drop" cx="18" cy="10" r="3.5" />
      <circle className="sa-drop" style={d('.8s')} cx="27" cy="8" r="3.5" />
      <path d="M6 18H38a3 3 0 0 1 3 3V39a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3Z" fill="currentColor" fillOpacity=".1" />
      <path d="M6 18L30 12L33 18" />
      <path d="M41 26H33a4 4 0 0 0 0 8H41" />
      <circle className="sa-blink" cx="34" cy="30" r="1.2" fill="currentColor" />
    </>
  ),
  // Gastos hormiga: una hormiga camina y deja un rastro de monedas que se van sumando
  hormiga: (
    <>
      <path d="M2 38H46" opacity=".35" />
      <g className="sart-coin"><circle cx="12" cy="43" r="2.5" /></g>
      <g className="sart-coin"><circle cx="22" cy="43" r="2.5" /></g>
      <g className="sart-coin"><circle cx="32" cy="43" r="2.5" /></g>
      <g className="sart-walk">
        <g className="sart-legs">
          <path d="M14 32L11 37M14 32L14 37M14 32L17 37" />
        </g>
        <ellipse cx="9" cy="30" rx="4.5" ry="3.2" fill="currentColor" fillOpacity=".25" />
        <circle cx="14.5" cy="30" r="2.2" />
        <circle cx="19" cy="28.5" r="2.4" fill="currentColor" fillOpacity=".25" />
        <path d="M20 26.5Q21 22 24 21M19 26.3Q18 22 20 20" />
      </g>
    </>
  ),
  // Amigos: dos personas conversan; los globos de chat aparecen por turnos
  amigos: (
    <>
      <g className="sa-seq"><rect x="3" y="3" width="16" height="9" rx="3" /><path d="M8 12L7 15L11 12" /></g>
      <g className="sa-seq" style={d('1.5s')}><rect x="29" y="3" width="16" height="9" rx="3" /><path d="M40 12L41 15L37 12" /></g>
      <circle cx="15" cy="22" r="5" />
      <circle cx="33" cy="22" r="5" />
      <path d="M5 42Q6 30 15 30Q24 30 25 42M23 42Q24 30 33 30Q42 30 43 42" />
    </>
  ),
  // Recordatorios: la campana se mece y suelta ondas
  recordatorios: (
    <>
      <g className="sa-sway" style={o('24px 7px')}>
        <path d="M14 33V22a10 10 0 0 1 20 0V33l3 4H11Z" fill="currentColor" fillOpacity=".1" />
        <circle cx="24" cy="41" r="2.2" />
        <path d="M24 7V10" />
      </g>
      <path className="sa-ring" d="M8 15Q4 22 8 29M40 15Q44 22 40 29" />
      <path className="sa-ring" style={d('.15s')} d="M4 11Q-1 22 4 33M44 11Q49 22 44 33" opacity=".6" />
    </>
  ),
  // Calendario de tu plata: los días se encienden uno por uno
  calendario: (
    <>
      <rect x="6" y="9" width="36" height="34" rx="3" />
      <path d="M6 17H42M15 5V12M33 5V12" />
      {[0, 1, 2].flatMap(r => [0, 1, 2].map(c => (
        <rect key={`${r}${c}`} className="sa-seq" style={d(`${(r * 3 + c) * 0.25}s`)}
              x={11 + c * 10} y={21 + r * 7} width="6" height="4" rx="1" fill="currentColor" />
      )))}
    </>
  ),
  // Resumen y estadísticas: las barras crecen y brilla una chispa
  resumen: (
    <>
      <path d="M5 41H43" />
      <rect className="sa-grow" x="9" y="25" width="7" height="16" rx="1" fill="currentColor" fillOpacity=".2" />
      <rect className="sa-grow" style={d('.2s')} x="20" y="15" width="7" height="26" rx="1" fill="currentColor" fillOpacity=".2" />
      <rect className="sa-grow" style={d('.4s')} x="31" y="21" width="7" height="20" rx="1" fill="currentColor" fillOpacity=".2" />
      <path className="sa-pulse" style={d('.9s')} d="M40 4Q40.8 8.2 45 9Q40.8 9.8 40 14Q39.2 9.8 35 9Q39.2 8.2 40 4Z" fill="currentColor" />
    </>
  ),
  // Presupuestos: la torta se va llenando
  presupuestos: (
    <>
      <circle cx="24" cy="24" r="16" opacity=".3" />
      <circle className="sa-draw" style={{ '--to': '28' } as React.CSSProperties} cx="24" cy="24" r="16" pathLength="100"
              transform="rotate(-90 24 24)" strokeWidth="3" />
      <path d="M24 24V8M24 24L36 32" />
      <circle cx="24" cy="24" r="2" fill="currentColor" />
    </>
  ),
  // Metas: la flecha da en el blanco y los anillos laten
  metas: (
    <>
      <circle className="sa-wave" style={d('.75s')} cx="22" cy="26" r="17" />
      <circle cx="22" cy="26" r="17" />
      <circle cx="22" cy="26" r="11" />
      <circle cx="22" cy="26" r="4.5" fill="currentColor" fillOpacity=".3" />
      <g className="sa-hit">
        <path d="M22 26L42 6" />
        <path d="M36 6H42V12M38 4L44 4M44 4V10" />
      </g>
    </>
  ),
  // Ahorro e inversiones: la gráfica sube y crece una moneda
  inversiones: (
    <>
      <path d="M5 42H43M5 42V6" opacity=".4" />
      <polyline className="sa-draw" points="7,36 15,29 22,32 31,19 40,11" pathLength="100" />
      <path className="sa-blink" d="M34 11H40V17" />
      <circle className="sa-pulse" style={d('1s')} cx="14" cy="14" r="5" fill="currentColor" fillOpacity=".15" />
      <path d="M14 11V17" />
    </>
  ),
  // Mi negocio: la tienda abierta, la luz del letrero parpadea y llega una caja
  negocio: (
    <>
      <path d="M6 17L10 7H38L42 17" />
      <path d="M6 17Q10 22 14 17Q18 22 22 17Q26 22 30 17Q34 22 38 17Q41 21 42 17" fill="currentColor" fillOpacity=".15" />
      <path d="M9 20V42H39V20" />
      <rect x="14" y="28" width="9" height="14" rx="1" />
      <circle className="sa-blink" cx="33" cy="26" r="1.6" fill="currentColor" />
      <g className="sa-bounce"><rect x="27" y="33" width="9" height="9" rx="1" fill="currentColor" fillOpacity=".25" /><path d="M27 37H36M31.5 33V37" /></g>
    </>
  ),
  // Declaración de renta: la balanza se mece hasta quedar equilibrada
  renta: (
    <>
      <path d="M24 10V40M15 40H33M20 44H28" />
      <circle cx="24" cy="9" r="2" fill="currentColor" />
      <g className="sart-beam"><path d="M7 13H41" /></g>
      <g className="sart-pan-l"><path d="M7 13L3 25M7 13L11 25M2 25Q7 31 12 25Z" /></g>
      <g className="sart-pan-r"><path d="M41 13L37 25M41 13L45 25M36 25Q41 31 46 25Z" /></g>
    </>
  ),
  // ¿Cuánto gasto en…?: los productos saltan dentro de la canasta
  productos: (
    <>
      <ellipse className="sa-bounce" cx="17" cy="17" rx="3.5" ry="4.5" fill="currentColor" fillOpacity=".2" />
      <g className="sa-bounce" style={d('.35s')}><rect x="23" y="7" width="5" height="13" rx="1.5" fill="currentColor" fillOpacity=".2" /><path d="M24.5 7V4H26.5V7" /></g>
      <circle className="sa-bounce" style={d('.7s')} cx="33" cy="17" r="3.5" fill="currentColor" fillOpacity=".2" />
      <path d="M5 21H43L38 42H10Z" fill="currentColor" fillOpacity=".08" />
      <path d="M17 21V42M24 21V42M31 21V42" opacity=".4" />
    </>
  ),
  // Mis recibos: el recibo sale de la impresora y una línea lo escanea
  recibos: (
    <>
      <defs>
        <clipPath id="sart-slot"><rect x="0" y="0" width="48" height="30" /></clipPath>
      </defs>
      <g clipPath="url(#sart-slot)">
        <g className="sart-paper">
          <path d="M13 30V6L16 4L19 6L22 4L25 6L28 4L31 6L34 4L35 5V30" fill="currentColor" fillOpacity=".08" />
          <path d="M17 11H31M17 16H28M17 21H31M17 26H25" opacity=".7" />
        </g>
        <path className="sart-scan" d="M10 0H38" strokeWidth="1.5" />
      </g>
      <rect x="6" y="30" width="36" height="11" rx="2.5" />
      <path d="M11 30H37" strokeWidth="3" opacity=".5" />
      <circle className="sart-led" cx="36" cy="36" r="1.3" fill="currentColor" />
    </>
  ),
  // Importar extracto: las filas del archivo se leen y salen hacia la app
  importar: (
    <>
      <path d="M7 4H23L29 10V44H7Z" fill="currentColor" fillOpacity=".08" />
      <path d="M23 4V10H29" />
      <path className="sa-seq" d="M11 17H25" />
      <path className="sa-seq" style={d('.35s')} d="M11 23H25" />
      <path className="sa-seq" style={d('.7s')} d="M11 29H25" />
      <path className="sa-seq" style={d('1.05s')} d="M11 35H20" />
      <g className="sa-nudge"><path d="M30 26H44M39 21L44 26L39 31" /></g>
    </>
  ),
  // Notas: las líneas se escriben solas y el lápiz flota
  notas: (
    <>
      <rect x="7" y="5" width="28" height="38" rx="2" fill="currentColor" fillOpacity=".08" />
      <path className="sa-draw" d="M12 14H30" pathLength="100" />
      <path className="sa-draw" style={d('.4s')} d="M12 21H30" pathLength="100" />
      <path className="sa-draw" style={d('.8s')} d="M12 28H24" pathLength="100" />
      <g className="sa-float"><path d="M31 37L43 25L46 28L34 40L30 41Z" fill="currentColor" fillOpacity=".2" /><path d="M40 28L43 31" /></g>
    </>
  ),
  // Gastos compartidos: una moneda pasa de una persona a otra
  compartidos: (
    <>
      <circle cx="9" cy="24" r="4.5" />
      <circle cx="39" cy="24" r="4.5" />
      <path d="M2 42Q2 31 9 31Q16 31 16 42M32 42Q32 31 39 31Q46 31 46 42" />
      <g className="sa-pass"><circle cx="16" cy="20" r="3.5" fill="currentColor" fillOpacity=".25" /><path d="M16 18.5V21.5" /></g>
      <path d="M18 12Q24 7 30 12" opacity=".35" strokeDasharray="2 3" />
    </>
  ),
  // Comentarios y sugerencias: un corazón late dentro del globo
  opiniones: (
    <>
      <path d="M5 7H43V33H21L12 41V33H5Z" fill="currentColor" fillOpacity=".08" />
      <path className="sa-beat" d="M24 28C17 23 15 19.5 15 17A4 4 0 0 1 24 15A4 4 0 0 1 33 17C33 19.5 31 23 24 28Z" fill="currentColor" fillOpacity=".3" />
    </>
  ),
  // Configuración: el engranaje gira despacio
  configuracion: (
    <>
      <g className="sa-spin">
        <circle cx="24" cy="24" r="11" fill="currentColor" fillOpacity=".08" />
        <path d="M24 5V11M24 37V43M5 24H11M37 24H43M10.6 10.6L14.8 14.8M33.2 33.2L37.4 37.4M10.6 37.4L14.8 33.2M33.2 14.8L37.4 10.6" strokeWidth="3" />
      </g>
      <circle cx="24" cy="24" r="4" />
    </>
  ),
  // Mi perfil: la persona con una chispa que brilla
  perfil: (
    <>
      <circle cx="22" cy="17" r="7" />
      <path d="M8 42Q8 28 22 28Q36 28 36 42" fill="currentColor" fillOpacity=".08" />
      <path className="sa-pulse" d="M39 5Q39.8 9.2 44 10Q39.8 10.8 39 15Q38.2 10.8 34 10Q38.2 9.2 39 5Z" fill="currentColor" />
    </>
  ),

  // ── Configuración ──
  // Seguridad: una línea escanea la huella
  'cfg-seguridad': (
    <>
      <path d="M10 25Q11 8 24 8Q37 8 38 25" opacity=".8" />
      <path d="M14 34Q14 13 24 13Q34 13 34 30" />
      <path d="M19 39Q18 19 24 19Q30 19 30 36" />
      <path d="M24 25V42" />
      <path className="sa-scan" d="M6 0H42" strokeWidth="1.5" />
    </>
  ),
  // Apariencia: los colores de la paleta se encienden por turnos
  'cfg-apariencia': (
    <>
      <path d="M24 6C12 6 6 14 6 24C6 34 14 42 22 42C26 42 26 38 24 36C22 33 24 30 28 30H34C39 30 42 27 42 22C42 13 34 6 24 6Z" fill="currentColor" fillOpacity=".08" />
      <circle className="sa-seq" cx="15" cy="21" r="3" fill="currentColor" />
      <circle className="sa-seq" style={d('.4s')} cx="22" cy="13" r="3" fill="currentColor" />
      <circle className="sa-seq" style={d('.8s')} cx="31" cy="14" r="3" fill="currentColor" />
      <circle className="sa-seq" style={d('1.2s')} cx="36" cy="22" r="3" fill="currentColor" />
    </>
  ),
  // Notificaciones: la campana suena y aparece el puntico del aviso
  'cfg-notificaciones': (
    <>
      <g className="sa-sway" style={o('24px 7px')}>
        <path d="M14 33V22a10 10 0 0 1 20 0V33l3 4H11Z" fill="currentColor" fillOpacity=".1" />
        <circle cx="24" cy="41" r="2.2" />
        <path d="M24 7V10" />
      </g>
      <circle className="sa-pulse" cx="36" cy="11" r="4" fill="currentColor" />
    </>
  ),
  // Asistente con IA: las chispas brillan una tras otra
  'cfg-ia': (
    <>
      <path className="sa-pulse" d="M22 8Q24 22 38 24Q24 26 22 40Q20 26 6 24Q20 22 22 8Z" fill="currentColor" fillOpacity=".2" />
      <path className="sa-seq" d="M38 4Q38.7 8.3 43 9Q38.7 9.7 38 14Q37.3 9.7 33 9Q37.3 8.3 38 4Z" fill="currentColor" />
      <path className="sa-seq" style={d('1.2s')} d="M38 34Q38.5 37.5 42 38Q38.5 38.5 38 42Q37.5 38.5 34 38Q37.5 37.5 38 34Z" fill="currentColor" />
    </>
  ),
  // Cuenta y perfil: la tarjeta de identidad se va llenando
  'cfg-cuenta': (
    <>
      <rect x="4" y="9" width="40" height="30" rx="3" fill="currentColor" fillOpacity=".08" />
      <circle cx="15" cy="21" r="4.5" />
      <path d="M8 34Q8 27 15 27Q22 27 22 34" />
      <path className="sa-draw" d="M27 18H39" pathLength="100" />
      <path className="sa-draw" style={d('.35s')} d="M27 24H39" pathLength="100" />
      <path className="sa-draw" style={d('.7s')} d="M27 30H34" pathLength="100" />
    </>
  ),
  // Finanzas: la pila de monedas crece
  'cfg-finanzas': (
    <>
      <path d="M8 42H40" opacity=".4" />
      <g className="sa-drop" style={d('0s')}><ellipse cx="24" cy="37" rx="11" ry="3.5" fill="currentColor" fillOpacity=".15" /></g>
      <g className="sa-drop" style={d('.4s')}><ellipse cx="24" cy="30" rx="11" ry="3.5" fill="currentColor" fillOpacity=".15" /></g>
      <g className="sa-drop" style={d('.8s')}><ellipse cx="24" cy="23" rx="11" ry="3.5" fill="currentColor" fillOpacity=".15" /></g>
      <g className="sa-drop" style={d('1.2s')}><ellipse cx="24" cy="16" rx="11" ry="3.5" fill="currentColor" fillOpacity=".25" /><path d="M24 14.5V17.5" /></g>
    </>
  ),
  // Sonidos y animaciones: las ondas salen del parlante
  'cfg-sonidos': (
    <>
      <path d="M6 19H13L22 11V37L13 29H6Z" fill="currentColor" fillOpacity=".15" />
      <path className="sa-seq" d="M28 18Q32 24 28 30" />
      <path className="sa-seq" style={d('.3s')} d="M33 13Q40 24 33 35" />
      <path className="sa-seq" style={d('.6s')} d="M38 8Q48 24 38 40" />
    </>
  ),
  // Categorías: los cuadritos laten por turnos
  'cfg-gestion': (
    <>
      <rect className="sa-pulse" x="7" y="7" width="14" height="14" rx="2.5" />
      <rect className="sa-pulse" style={d('.5s')} x="27" y="7" width="14" height="14" rx="2.5" fill="currentColor" fillOpacity=".2" />
      <rect className="sa-pulse" style={d('1.5s')} x="7" y="27" width="14" height="14" rx="2.5" fill="currentColor" fillOpacity=".2" />
      <rect className="sa-pulse" style={d('1s')} x="27" y="27" width="14" height="14" rx="2.5" />
    </>
  ),
  // Datos y privacidad: el escudo se marca con un chulo
  'cfg-privacidad': (
    <>
      <path d="M24 5L39 11V23C39 32 33 39 24 43C15 39 9 32 9 23V11Z" fill="currentColor" fillOpacity=".1" />
      <path className="sa-draw" d="M17 24L22 29L32 18" pathLength="100" strokeWidth="2.5" />
    </>
  ),
  // Apoyar a FLOWI: el corazón late
  'cfg-apoyar': (
    <path className="sa-beat" d="M24 41C10 31 5 23 5 16.5A9 9 0 0 1 24 12A9 9 0 0 1 43 16.5C43 23 38 31 24 41Z" fill="currentColor" fillOpacity=".2" />
  ),
};

export const hasServiceArt = (id: string) => id in ART;

export function ServiceArt({ id, className = '' }: { id: string; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [run, setRun] = useState(false);
  // Solo se anima mientras se ve (las tarjetas de abajo no gastan batería)
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setRun(true); return; }
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { rootMargin: '40px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <svg ref={ref} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
         aria-hidden="true" className={`sart sart-${id} ${className}`} data-run={run ? '' : undefined}>
      {ART[id]}
    </svg>
  );
}
