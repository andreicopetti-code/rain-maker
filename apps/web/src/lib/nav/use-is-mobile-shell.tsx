'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { MOBILE_SHELL_MQ } from '@/lib/nav/breakpoints';

const MobileShellInitialContext = createContext(false);

function syncShellAttr(isMobile: boolean) {
  document.documentElement.dataset.shell = isMobile ? 'mobile' : 'desktop';
}

function readIsMobile(): boolean {
  const attr = document.documentElement.getAttribute('data-shell');
  if (attr === 'mobile') return true;
  if (attr === 'desktop') return false;
  return window.matchMedia(MOBILE_SHELL_MQ).matches;
}

function subscribe(onStoreChange: () => void) {
  const mq = window.matchMedia(MOBILE_SHELL_MQ);
  mq.addEventListener('change', onStoreChange);
  return () => mq.removeEventListener('change', onStoreChange);
}

function getSnapshot() {
  return readIsMobile();
}

type ProviderProps = {
  initialIsMobile: boolean;
  children: ReactNode;
};

/** Valor SSR (UA/CH) consumido por `getServerSnapshot`. */
export function MobileShellProvider({ initialIsMobile, children }: ProviderProps) {
  return (
    <MobileShellInitialContext.Provider value={initialIsMobile}>
      {children}
    </MobileShellInitialContext.Provider>
  );
}

/**
 * Shell mobile via matchMedia + `data-shell`.
 * `initialIsMobile` (SSR) evita hidratar em desktop e depois remountar
 * Funil/Agenda em modo touch. Se UA/CH divergir do script do `<head>`,
 * um layout effect corrige antes do paint.
 */
export function useIsMobileShell(): boolean {
  const initialIsMobile = useContext(MobileShellInitialContext);
  const storeValue = useSyncExternalStore(subscribe, getSnapshot, () => initialIsMobile);
  const [layoutValue, setLayoutValue] = useState<boolean | null>(null);

  useLayoutEffect(() => {
    const next = readIsMobile();
    syncShellAttr(next);
    setLayoutValue(next === storeValue ? null : next);
  }, [storeValue]);

  useEffect(() => {
    syncShellAttr(storeValue);
    setLayoutValue(null);
  }, [storeValue]);

  return layoutValue ?? storeValue;
}
