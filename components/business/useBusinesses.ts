'use client';
import { useEffect, useMemo, useState } from 'react';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/hooks/useAuth';
import { updateUserProfile } from '@/lib/firestore';
import { Business, businessesPatch, getBusinesses } from '@/lib/businesses';

const ACTIVE_KEY = 'flowi_biz_active'; // negocio abierto la última vez (en este celular)

/** Negocios de la persona, el que está abierto y cómo guardar cambios. */
export function useBusinesses() {
  const { user, profile } = useAuth();
  const list = useMemo(() => getBusinesses(profile as any, tr('Mi negocio')), [profile]);
  const [activeId, setActiveId] = useState<string>('');
  useEffect(() => { try { setActiveId(localStorage.getItem(ACTIVE_KEY) || ''); } catch { /* sin almacenamiento */ } }, []);
  const active = list.find(b => b.id === activeId) || list[0];

  const select = (id: string) => {
    setActiveId(id);
    try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* sin almacenamiento */ }
  };
  const saveList = async (next: Business[]) => {
    if (!user) return;
    await updateUserProfile(user.uid, businessesPatch(next));
  };
  /** Cambia el negocio abierto (nombre, tipos o productos). */
  const saveActive = (patch: Partial<Business>) => saveList(list.map(b => (b.id === active.id ? { ...b, ...patch } : b)));

  return { list, active, firstId: list[0].id, select, saveList, saveActive };
}
