'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { tr } from '@/lib/i18n';
import { isPlayStoreApp } from '@/lib/appStore';

// Solo en la app instalada (pantalla de inicio o Play Store):
// 1) Deslizar el dedo a la izquierda o a la derecha pasa a la página vecina del menú inferior.
// 2) En Inicio, el botón atrás del celular pide tocarlo otra vez para salir (2 s).
const TABS = ['/', '/gastos', '/ingresos', '/deudas', '/servicios']; // mismo orden que BottomNav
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
    const onEnd = (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Date.now() - s.t > MAX_MS || Math.abs(dx) < MIN_DX || Math.abs(dx) < Math.abs(dy) * 2) return;
      if (window.getSelection()?.toString()) return;
      const next = idx + (dx < 0 ? 1 : -1);
      if (next < 0 || next >= TABS.length) return;
      try { navigator.vibrate?.(8); } catch { /* sin vibración */ }
      router.push(TABS[next]);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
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

  if (!exitHint) return null;
  return (
    <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[210] px-4 py-2 rounded-full bg-black/80 text-white text-sm shadow-lg animate-fade-in-up pointer-events-none whitespace-nowrap">
      {tr('Toca atrás otra vez para salir')}
    </div>
  );
}
