'use client';
import { tr } from '@/lib/i18n';
import { Bug, Store, Bell, StickyNote, Target, PieChart, Users, Receipt, ChevronRight, Settings, User, FileSpreadsheet, Landmark, Wallet, ShoppingBasket, UserPlus, MessageSquareHeart, CalendarDays, Scale, Home } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { comingFrom } from '@/components/layout/NavTracker';
import { Header } from '@/components/layout/Header';
import { ServiceGrid, ServiceItem } from '@/components/services/ServiceGrid';
import { BottomNav } from '@/components/layout/BottomNav';
import { ProfileModal } from '@/components/forms/ProfileModal';
import { Sparkles } from 'lucide-react';

// Orden por defecto, por grupos: lo que más se usa arriba; lo que aún no funciona y los ajustes, al final
const SERVICE_GROUPS = ['Lo más usado', 'Tu plata', 'Entiende tus gastos', 'Herramientas', 'Próximamente', 'Tu cuenta'];

const SERVICES: ServiceItem[] = [
  { id: 'cuentas', group: 'Lo más usado', title: 'Cuentas y patrimonio', description: 'Cuánto tienes en cada banco y en efectivo',
    icon: Wallet, href: '/servicios/cuentas', color: 'text-lime-500', bgColor: 'bg-lime-500/10', isNew: true },
  { id: 'hormiga', group: 'Lo más usado', title: 'Suscripciones y gastos hormiga', description: 'Lo pequeño que se repite y cuánto suma al año',
    icon: Bug, href: '/servicios/hormiga', color: 'text-rose-500', bgColor: 'bg-rose-500/10', isNew: true },
  { id: 'amigos', group: 'Lo más usado', title: 'Amigos', description: 'Busca a tus amigos en FLOWI, chatea con ellos y compartan gastos',
    icon: UserPlus, href: '/amigos', color: 'text-cyan-500', bgColor: 'bg-cyan-500/10', isNew: true },
  { id: 'recordatorios', group: 'Lo más usado', title: 'Recordatorios', description: 'Citas, fechas importantes y tus pagos del mes',
    icon: Bell, href: '/servicios/recordatorios', color: 'text-pink-500', bgColor: 'bg-pink-500/10' },
  { id: 'calendario', group: 'Lo más usado', title: 'Calendario de tu plata', description: '¿Te alcanza hasta fin de mes? Cuánto tendrías cada día',
    icon: CalendarDays, href: '/servicios/calendario', color: 'text-sky-500', bgColor: 'bg-sky-500/10', isNew: true },
  { id: 'resumen', group: 'Lo más usado', title: 'Resumen y estadísticas', description: 'Qué pasó este mes y en qué se te va la plata',
    icon: Sparkles, href: '/servicios/resumen', color: 'text-amber-500', bgColor: 'bg-amber-500/10', isNew: true },
  { id: 'presupuestos', group: 'Tu plata', title: 'Presupuestos', description: 'Cuánto quieres gastar por categoría (50/30/20)',
    icon: PieChart, href: '/servicios/presupuestos', color: 'text-purple-500', bgColor: 'bg-purple-500/10' },
  { id: 'metas', group: 'Tu plata', title: 'Metas', description: '¿Para qué ahorras? Viaje, moto, emergencias…',
    icon: Target, href: '/servicios/metas', color: 'text-emerald-500', bgColor: 'bg-emerald-500/10' },
  { id: 'inversiones', group: 'Tu plata', title: 'Ahorro e inversiones', description: 'Donde tu plata crece: CDT, Nu, Trii, fondos',
    icon: Landmark, href: '/servicios/inversiones', color: 'text-teal-500', bgColor: 'bg-teal-500/10', isNew: true },
  { id: 'negocio', group: 'Tu plata', title: 'Mi negocio', description: 'Tus ventas, costos y ganancia aparte de tu plata personal',
    icon: Store, href: '/servicios/negocio', color: 'text-orange-500', bgColor: 'bg-orange-500/10', isNew: true },
  { id: 'renta', group: 'Tu plata', title: 'Declaración de renta', description: 'Si te toca declarar y tus ingresos como los pide la DIAN',
    icon: Scale, href: '/servicios/renta', color: 'text-amber-500', bgColor: 'bg-amber-500/10', isNew: true },
  { id: 'productos', group: 'Entiende tus gastos', title: '¿Cuánto gasto en…?', description: 'Huevos, cerveza, gasolina: cuánto se te va y si subió el precio',
    icon: ShoppingBasket, href: '/servicios/productos', color: 'text-lime-500', bgColor: 'bg-lime-500/10', isNew: true },
  { id: 'recibos', group: 'Entiende tus gastos', title: 'Mis recibos', description: 'Tus compras escaneadas con todos sus productos',
    icon: Receipt, href: '/servicios/recibos', color: 'text-rose-500', bgColor: 'bg-rose-500/10', isNew: true },
  { id: 'importar', group: 'Herramientas', title: 'Importar extracto', description: 'Sube el Excel del banco y registro todo de una',
    icon: FileSpreadsheet, href: '/servicios/importar', color: 'text-sky-500', bgColor: 'bg-sky-500/10' },
  { id: 'notas', group: 'Herramientas', title: 'Notas', description: 'Datos que no quieres olvidar',
    icon: StickyNote, href: '/servicios/notas', color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
  { id: 'compartidos', group: 'Tu plata', title: 'Gastos compartidos', description: 'Quién te debe y a quién le debes, y cobra por WhatsApp',
    icon: Users, href: '/servicios/compartidos', color: 'text-orange-500', bgColor: 'bg-orange-500/10', isNew: true },
  { id: 'hogar', group: 'Tu plata', title: 'Hogar', description: 'Los gastos de la casa con tu pareja o tu familia',
    icon: Home, href: '/servicios/hogar', color: 'text-cyan-500', bgColor: 'bg-cyan-500/10', isNew: true },
  { id: 'opiniones', group: 'Tu cuenta', title: 'Comentarios y sugerencias', description: 'Cuéntanos qué te gusta, qué no y tus ideas',
    icon: MessageSquareHeart, href: '/servicios/opiniones', color: 'text-pink-500', bgColor: 'bg-pink-500/10', isNew: true },
  { id: 'configuracion', group: 'Tu cuenta', title: 'Configuración', description: 'Moneda, temas, sonidos y avisos',
    icon: Settings, href: '/configuracion', color: 'text-gray-500', bgColor: 'bg-gray-500/10' },
  { id: 'perfil', group: 'Tu cuenta', title: 'Mi perfil', description: 'Tu nombre, foto y datos de la cuenta',
    icon: User, href: '#', color: 'text-gray-500', bgColor: 'bg-gray-500/10' },
];

export default function ServiciosPage() {
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Al volver de una tarjeta (Comentarios, Metas…) la página queda donde ibas, no arriba del todo.
  // La posición se guarda al tocar algo y mientras se baja, nunca al salir: al abrir la tarjeta la página
  // nueva es más corta y el navegador sube el scroll antes, así que se guardaba una posición equivocada.
  useEffect(() => {
    const KEY = 'flowi-servicios-scroll';
    const here = () => window.location.pathname.replace(/\/$/, '') === '/servicios';
    const save = () => { if (here()) sessionStorage.setItem(KEY, String(Math.round(window.scrollY))); };
    const saved = Number(sessionStorage.getItem(KEY) || 0);
    // Solo al volver de una tarjeta; desde las pestañas de abajo (Inicio, Gastos, Ingresos, Deudas) se entra arriba
    const from = comingFrom();
    const fromCard = !!from && from !== '/servicios' && !['/', '/gastos', '/ingresos', '/deudas'].includes(from);
    let alive = true;
    if (saved > 0 && fromCard) {
      // Las tarjetas tardan en aparecer (orden guardado, datos): se intenta hasta 4 segundos
      let tries = 0;
      const go = () => {
        if (!alive) return;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max >= saved - 4 || tries++ > 80) window.scrollTo(0, Math.min(saved, Math.max(0, max)));
        else setTimeout(go, 50);
      };
      requestAnimationFrame(go);
    }
    let t: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => { clearTimeout(t); t = setTimeout(save, 120); };
    window.addEventListener('scroll', onScroll, { passive: true });
    // Al tocar una tarjeta se guarda en ese mismo instante (antes de que cambie de página)
    document.addEventListener('pointerdown', save, true);
    document.addEventListener('click', save, true);
    return () => {
      alive = false;
      clearTimeout(t);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('pointerdown', save, true);
      document.removeEventListener('click', save, true);
    };
  }, []);


  return (
    <div className="relative min-h-screen flex flex-col bg-deep">
      <Header />
      <main className={`relative flex-1 pb-32 p-4 pt-6 max-w-lg md:max-w-3xl lg:max-w-6xl mx-auto w-full t-mono`}>
        <div className="mb-6">
          <h1 className={`font-bold text-3xl t-widest t-title t-mono`}>
            {tr('Servicios')}
          </h1>
          <p className={`mt-1 text-text-secondary text-sm t-mono t-sub t-wide t-xs t-up`}>{tr('Herramientas para manejar tu dinero')}</p>
        </div>


      {/* Grid de Servicios (agrupada; se puede reordenar manteniendo presionada una tarjeta) */}
      <ServiceGrid services={SERVICES} groups={SERVICE_GROUPS} query="" onProfile={() => setShowProfileModal(true)} />

      </main>
      <BottomNav />
      {showProfileModal && <ProfileModal onClose={() => setShowProfileModal(false)} />}
    </div>
  );
}
