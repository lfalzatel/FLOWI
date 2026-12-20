'use client';
import { tr } from '@/lib/i18n';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Sheet } from '@/components/ui';
import { SERVICE_INFO, serviceHex } from '@/lib/serviceInfo';
import type { ServiceItem } from './ServiceGrid';
import { ServiceArt, hasServiceArt } from './ServiceArt';

// Expediente de un servicio: ilustración con brillo de su color, qué hace, cómo se usa y qué trae
// el plan gratis. «Abrir» entra al servicio; ‹ › pasan al servicio de al lado. Estilo en app/ui-kit.css (.svc-*).
export function ServiceDossier({ service, list, onNavigate, onOpen, onClose }: {
  service: ServiceItem;
  list: ServiceItem[];          // servicios que tienen expediente, en el orden de la pantalla
  onNavigate: (s: ServiceItem) => void;
  onOpen: (s: ServiceItem) => void;
  onClose: () => void;
}) {
  const info = SERVICE_INFO[service.id];
  if (!info) return null;
  const i = list.findIndex(s => s.id === service.id);
  const go = (d: number) => list.length > 1 && onNavigate(list[(i + d + list.length) % list.length]);
  const Icon = service.icon;
  return (
    <Sheet onClose={onClose} variant="dialog" className="ui-bare ui-lg svc-dossier" z={150}>
      <div key={service.id} className="svc-dossier-in flex flex-col min-h-0 max-h-[min(85svh,44rem)]" style={{ '--k': serviceHex(service.color) } as React.CSSProperties}>
        <div className="svc-art relative grid place-items-center h-36 sm:h-44 shrink-0 overflow-hidden">
          <div className="svc-art-ring" aria-hidden="true" />
          {hasServiceArt(service.id)
            ? <ServiceArt id={service.id} className="svc-art-glow relative w-24 h-24 sm:w-28 sm:h-28" />
            : <Icon className="svc-art-icon relative w-16 h-16 sm:w-20 sm:h-20" strokeWidth={1.5} aria-hidden="true" />}
          <button type="button" onClick={onClose} aria-label={tr('Cerrar')}
                  className="absolute top-2 right-2 w-11 h-11 grid place-items-center rounded-full bg-black/40 text-white/90 hover:bg-black/60 t-sq">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pt-4 pb-3 sm:px-6">
          <p className="svc-tag text-xs font-semibold uppercase tracking-wider">{tr(service.group)}{service.isNew ? ` · ${tr('Nuevo')}` : ''}</p>
          <h2 className="svc-dtitle mt-1 text-2xl font-bold leading-tight text-text-primary t-mono">{tr(service.title)}</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-text-secondary">{tr(info.what)}</p>
          <h3 className="svc-h mt-5 mb-2 text-xs font-bold uppercase tracking-wider">{tr('Cómo se usa')}</h3>
          <ol className="space-y-2">
            {info.steps.map((s, n) => (
              <li key={n} className="flex gap-3 items-start text-sm leading-snug text-text-primary">
                <span className="svc-num shrink-0 w-6 h-6 grid place-items-center rounded-full text-xs font-bold t-sq">{n + 1}</span>
                <span className="pt-0.5">{tr(s)}</span>
              </li>
            ))}
          </ol>
          {info.plan && <p className="svc-plan mt-4 px-3 py-2 text-[13px] leading-snug rounded-lg text-text-secondary t-sq">{tr(info.plan)}</p>}
        </div>
        <div className="flex items-center gap-2 px-5 pb-5 pt-2 sm:px-6 shrink-0">
          <button type="button" onClick={() => go(-1)} aria-label={tr('Servicio anterior')}
                  className="svc-nav w-11 h-11 grid place-items-center rounded-full t-sq"><ChevronLeft className="w-5 h-5" /></button>
          <button type="button" onClick={() => go(1)} aria-label={tr('Servicio siguiente')}
                  className="svc-nav w-11 h-11 grid place-items-center rounded-full t-sq"><ChevronRight className="w-5 h-5" /></button>
          <button type="button" onClick={() => onOpen(service)} autoFocus
                  className="svc-open ml-auto min-h-11 px-6 py-2.5 rounded-xl font-bold text-sm t-sq">
            {tr('Abrir')} <span aria-hidden="true">›</span>
          </button>
        </div>
      </div>
    </Sheet>
  );
}
