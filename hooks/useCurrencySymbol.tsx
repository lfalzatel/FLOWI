'use client';
import { useAuth } from '@/hooks/useAuth';
import { currencySymbol, defaultCurrency } from '@/lib/format';

/** Símbolo de la moneda de la persona ("$", "€"…) para ponerlo en los campos de dinero. */
export function useCurrencySymbol(): string {
  const { profile } = useAuth();
  return currencySymbol(profile?.currency || defaultCurrency());
}

/** El símbolo como elemento, para usarlo dentro de JSX: <CurrencySign /> */
export function CurrencySign() {
  return <>{useCurrencySymbol()}</>;
}
