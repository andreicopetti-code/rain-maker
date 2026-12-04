'use client';

import { createContext, useContext, type ReactNode } from 'react';

const PaneActiveContext = createContext(true);

/** Provider por pane do shell — `false` quando a aba está em keep-alive inativa. */
export function PaneActiveProvider({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  return (
    <PaneActiveContext.Provider value={active}>{children}</PaneActiveContext.Provider>
  );
}

/**
 * Se estamos no pane ativo do shell mobile.
 * Fora do AppPageCache (desktop / 1ª paint) assume `true`.
 */
export function useIsPaneActive(): boolean {
  return useContext(PaneActiveContext);
}
