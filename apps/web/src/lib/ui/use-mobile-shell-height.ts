'use client';

import { useEffect } from 'react';

const KEYBOARD_HEIGHT_THRESHOLD_PX = 120;

function isEditableTarget(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    if (target instanceof HTMLInputElement) {
      const type = (target.type || 'text').toLowerCase();
      if (
        type === 'button' ||
        type === 'submit' ||
        type === 'reset' ||
        type === 'checkbox' ||
        type === 'radio' ||
        type === 'file' ||
        type === 'hidden' ||
        type === 'range' ||
        type === 'color'
      ) {
        return false;
      }
    }
    return true;
  }
  return target.isContentEditable;
}

function scrollFocusedIntoView(el: HTMLElement) {
  // Espera o teclado/visualViewport assentar (Android/iOS).
  window.requestAnimationFrame(() => {
    window.setTimeout(() => {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    }, 80);
  });
}

/**
 * Mantém `--app-shell-height` no visualViewport e trata teclado virtual:
 * - `data-keyboard="open"` esconde a tab bar (não cobre inputs)
 * - focus em input/textarea → scroll-into-view
 */
export function useMobileShellHeight() {
  useEffect(() => {
    const root = document.documentElement;
    let focusScrollTimer = 0;

    function syncViewport() {
      const vv = window.visualViewport;
      const layoutHeight = window.innerHeight;
      const height = Math.round(vv?.height ?? layoutHeight);
      if (height > 0) {
        root.style.setProperty('--app-shell-height', `${height}px`);
      }
      const top = Math.round(vv?.offsetTop ?? 0);
      root.style.setProperty('--app-shell-top', `${top}px`);

      const inset = Math.max(0, Math.round(layoutHeight - height - top));
      root.style.setProperty('--keyboard-inset', `${inset}px`);

      const keyboardOpen = inset >= KEYBOARD_HEIGHT_THRESHOLD_PX;
      if (keyboardOpen) root.setAttribute('data-keyboard', 'open');
      else root.removeAttribute('data-keyboard');
    }

    function onFocusIn(event: FocusEvent) {
      if (!isEditableTarget(event.target)) return;
      // Marca cedo (antes do resize do VV) para esconder a tab bar no iOS.
      root.setAttribute('data-keyboard', 'open');
      window.clearTimeout(focusScrollTimer);
      focusScrollTimer = window.setTimeout(() => {
        syncViewport();
        if (event.target instanceof HTMLElement) {
          scrollFocusedIntoView(event.target);
        }
      }, 50);
    }

    function onFocusOut() {
      // iOS às vezes demora a fechar o teclado / atualizar o VV.
      window.setTimeout(syncViewport, 160);
    }

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    document.addEventListener('visibilitychange', syncViewport);
    window.addEventListener('pageshow', syncViewport);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      window.clearTimeout(focusScrollTimer);
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      document.removeEventListener('visibilitychange', syncViewport);
      window.removeEventListener('pageshow', syncViewport);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.removeAttribute('data-keyboard');
      root.style.removeProperty('--keyboard-inset');
    };
  }, []);
}
