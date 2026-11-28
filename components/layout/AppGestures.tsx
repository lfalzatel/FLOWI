'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { tr } from '@/lib/i18n';
import { isPlayStoreApp } from '@/lib/appStore';
import { LayoutDashboard, TrendingDown, TrendingUp, CreditCard, Grid, ChevronLeft, ChevronRight } from 'lucide-react';

// Solo en la app instalada (pantalla de inicio o Play Store):
// 1) Deslizar el dedo a la izquierda o a la derecha pasa a la página vecina del menú inferior.
// 2) En Inicio, el botón atrás del celular pide tocarlo otra vez para salir (2 s).
const TABS = ['/', '/gastos', '/ingresos', '/deudas', '/servicios']; // mismo orden que BottomNav
const TAB_INFO = [
  { icon: LayoutDashboard, label: 'Inicio' },
  { icon: TrendingDown, label: 'Gastos' },
  { icon: TrendingUp, label: 'Ingresos' },
  { icon: CreditCard, label: 'Deudas' },
  { icon: Grid, label: 'Servicios' },
];
const MIN_DX = 80;      // px que debe recorrer el dedo
const EDGE = 24;        // los bordes de la pantalla son del gesto de atrás del sistema
const MAX_MS = 700;
const EXIT_MS = 2000;

function isInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as any).standalone === true
    || isPlayStoreApp();
}

// No robar el gesto a listas que se desplazan de lado, campos de texto, gráficos o ventanas abiertas
function blocksSwipe(el: Element | null): boolean {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.matches('input, textarea, select, [contenteditable="true"], [data-no-swipe], [role="dialog"], .recharts-wrapper')) return true;
    const s = getComputedStyle(n);
    if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true;
  }
  return false;
}

function modalOpen(): boolean {
  return !!document.querySelector('[role="dialog"], [aria-modal="true"]') || document.documentElement.style.overflow === 'hidden';
}

export function AppGestures() {
  const pathname = usePathname();
  const router = useRouter();
  const [installed, setInstalled] = useState(false);
  const [exitHint, setExitHint] = useState(false);
  // Indicador mientras se desliza: a qué página va (índice), de qué lado sale y cuánto falta (0 a 1)
  const [drag, setDrag] = useState<{ to: number; side: 'left' | 'right'; p: number; go?: boolean } | null>(null);

  useEffect(() => { setInstalled(isInstalled()); }, []);

  // ── Deslizar entre páginas ──
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => {
    if (!installed) return;
    const idx = TABS.indexOf(pathname);
    if (idx < 0) return;

    const onStart = (e: TouchEvent) => {
      start.current = null;
      if (e.touches.length !== 1 || modalOpen()) return;
      const t = e.touches[0];
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (blocksSwipe(e.target as Element)) return;
      start.current = { x: t.clientX, y: t.clientY, t: Date.now() };
    };
    const onMove = (e: TouchEvent) => {
      const s = start.current;
      if (!s) return;
      const t = e.touches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      // Si el dedo va más hacia abajo o arriba, es scroll normal: no hay gesto
      if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) { start.current = null; setDrag(null); return; }
      if (Math.abs(dx) < 16) { setDrag(null); return; }
      const to = idx + (dx < 0 ? 1 : -1);
      if (to < 0 || to >= TABS.length) { setDrag(null); return; }
      setDrag({ to, side: dx < 0 ? 'right' : 'left', p: Math.min(1, Math.abs(dx) / MIN_DX) });
    };
    const onEnd = (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) { setDrag(null); return; }
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      const ok = Date.now() - s.t <= MAX_MS * 2 && Math.abs(dx) >= MIN_DX && Math.abs(dx) >= Math.abs(dy) * 2
        && !window.getSelection()?.toString();
      const next = idx + (dx < 0 ? 1 : -1);
      if (!ok || next < 0 || next >= TABS.length) { setDrag(null); return; }
      try { navigator.vibrate?.(8); } catch { /* sin vibración */ }
      setDrag({ to: next, side: dx < 0 ? 'right' : 'left', p: 1, go: true });
      router.push(TABS[next]);
      setTimeout(() => setDrag(null), 380);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      setDrag(null);
    };
  }, [installed, pathname, router]);

  // ── Botón atrás en Inicio: tocar 2 veces para salir ──
  // Se agrega una entrada "de guardia" en el historial. El primer atrás solo la quita y muestra el
  // aviso; si se vuelve a tocar en 2 s, el celular hace lo normal (cerrar la app). Si no, se repone.
  useEffect(() => {
    if (!installed || pathname !== '/') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const guard = () => {
      if (!(history.state as any)?.flowiExitGuard) {
        history.pushState({ ...(history.state || {}), flowiExitGuard: true }, '', location.href);
      }
    };
    guard();
    const onPop = () => {
      if (location.pathname !== '/' || (history.state as any)?.flowiExitGuard) return;
      setExitHint(true);
      clearTimeout(timer);
      timer = setTimeout(() => {
        setExitHint(false);
        if (location.pathname === '/') guard();
      }, EXIT_MS);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      clearTimeout(timer);
      setExitHint(false);
    };
  }, [installed, pathname]);

  return (
    <>
      {drag && <SwipeHint {...drag} />}
      {exitHint && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[210] px-4 py-2 rounded-full bg-black/80 text-white text-sm shadow-lg animate-fade-in-up pointer-events-none whitespace-nowrap">
          {tr('Toca atrás otra vez para salir')}
        </div>
      )}
    </>
  );
}

// Burbuja de vidrio que entra desde el lado hacia donde va la página, con el ícono y el nombre de la
// página siguiente. Un anillo se llena a medida que el dedo avanza; lleno = al soltar cambia de página.
function SwipeHint({ to, side, p, go }: { to: number; side: 'left' | 'right'; p: number; go?: boolean }) {
  const { icon: Icon, label } = TAB_INFO[to];
  const ready = p >= 1;
  const R = 27, C = 2 * Math.PI * R;
  const shift = go ? 0 : (1 - p) * 70; // entra desde el borde
  const Arrow = side === 'right' ? ChevronLeft : ChevronRight;
  return (
    <div className="fixed top-1/2 z-[220] pointer-events-none flex flex-col items-center gap-2"
         style={{
           [side]: 18,
           transform: `translateY(-50%) translateX(${side === 'right' ? shift : -shift}px) scale(${go ? 1.15 : 0.85 + p * 0.15})`,
           opacity: go ? 0 : Math.min(1, p * 1.6),
           transition: go ? 'transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s' : 'transform .06s linear, opacity .06s linear',
         } as React.CSSProperties}>
      <div className="relative w-16 h-16 rounded-full glass-card-strong border border-accent/25 shadow-xl shadow-black/40 flex items-center justify-center">
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 64 64" aria-hidden>
          <circle cx="32" cy="32" r={R} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-white/10" />
          <circle cx="32" cy="32" r={R} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
                  className="text-accent" strokeDasharray={C} strokeDashoffset={C * (1 - p)} />
        </svg>
        <div className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors duration-150 ${ready ? 'bg-accent text-deep' : 'bg-accent/10 text-accent'}`}>
          <Icon className="w-5 h-5" />
        </div>
        <Arrow className={`absolute w-4 h-4 text-accent ${side === 'right' ? '-left-5' : '-right-5'}`} style={{ opacity: p }} />
      </div>
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/60 text-white backdrop-blur">{tr(label)}</span>
    </div>
  );
}
