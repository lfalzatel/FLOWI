'use client';
import { useEffect, useRef, useState } from 'react';

// Ilustraciones animadas propias de algunos servicios (estilo de las tarjetas de «El código de la
// mosca»): cada una cuenta lo que hace su servicio. Se dibujan con el color del servicio
// (currentColor) y solo se mueven mientras se ven en pantalla; con Animaciones suaves o apagadas,
// o «reducir movimiento» del celular, se quedan quietas (app/ui-kit.css, .sart-*).
// Los servicios sin dibujo propio siguen con su ícono normal.
const ART: Record<string, JSX.Element> = {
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
