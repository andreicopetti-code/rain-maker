'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { lockBodyScroll } from '@/lib/ui/body-scroll-lock';

type Props = {
  open: boolean;
  children: ReactNode;
};

/**
 * Renderiza overlay no `document.body` e trava o scroll de fundo.
 * Evita pan horizontal do funil “vazar” por baixo do modal no mobile.
 */
export function OverlayPortal({ open, children }: Props) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || !mounted) return;
    return lockBodyScroll();
  }, [open, mounted]);

  if (!open || !mounted) return null;
  return createPortal(children, document.body);
}
