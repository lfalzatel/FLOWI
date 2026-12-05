'use client';
import { useEffect } from 'react';
import { installFormFlow } from '@/lib/formFlow';

/** Activa el "Siguiente" entre campos en los formularios (ver lib/formFlow.ts). No pinta nada. */
export function FormFlow() {
  useEffect(() => installFormFlow(), []);
  return null;
}
