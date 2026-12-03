// Medalla de oro, plata o bronce con su número y cinta (la usa el ranking y la animación del premio).

export const MEDAL_STYLE: Record<number, { face: string; rim: string; text: string; name: string }> = {
  1: { face: 'radial-gradient(circle at 35% 30%, #FFF6C8 0%, #F8D24A 38%, #D99A10 100%)', rim: '#FFE9A3', text: '#5A3A00', name: 'Oro' },
  2: { face: 'radial-gradient(circle at 35% 30%, #FFFFFF 0%, #D9DEE6 40%, #9AA3B2 100%)', rim: '#F1F4F8', text: '#1F2937', name: 'Plata' },
  3: { face: 'radial-gradient(circle at 35% 30%, #FFD9B8 0%, #E08A4E 42%, #9C4F1F 100%)', rim: '#FFD3B0', text: '#3D1A05', name: 'Bronce' },
};

/** Medalla redonda; con ribbon=true lleva la cinta arriba (versión grande). */
export function Medal({ place, size = 28, ribbon = false }: { place: number; size?: number; ribbon?: boolean }) {
  const m = MEDAL_STYLE[place];
  if (!m) return <span className="inline-flex items-center justify-center font-bold text-text-muted text-sm" style={{ width: size, height: size }}>{place}</span>;
  return (
    <span className="relative inline-flex flex-col items-center shrink-0" style={{ width: size }} aria-label={m.name}>
      {ribbon && (
        <span className="relative block" style={{ width: size * 0.62, height: size * 0.42, marginBottom: -size * 0.08 }} aria-hidden="true">
          <span className="absolute left-0 top-0 h-full" style={{ width: '50%', background: '#3B5BDB', borderLeft: `${size * 0.03}px solid #E03131`, transform: 'skewX(18deg)', transformOrigin: 'bottom' }} />
          <span className="absolute right-0 top-0 h-full" style={{ width: '50%', background: '#3B5BDB', borderRight: `${size * 0.03}px solid #E03131`, transform: 'skewX(-18deg)', transformOrigin: 'bottom' }} />
        </span>
      )}
      <span className="relative flex items-center justify-center rounded-full font-black"
            style={{ width: size, height: size, background: m.face, color: m.text, border: `${Math.max(2, size * 0.05)}px solid ${m.rim}`,
                     boxShadow: `inset 0 0 0 ${Math.max(1, size * 0.04)}px rgba(255,255,255,.35), 0 ${size * 0.06}px ${size * 0.18}px rgba(0,0,0,.25)`,
                     fontSize: size * 0.48, lineHeight: 1 }}>
        {place}
      </span>
    </span>
  );
}
