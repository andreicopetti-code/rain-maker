import { MOBILE_SHELL_MAX_WIDTH_PX } from '@/lib/nav/breakpoints';

const MOBILE_UA_RE =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Silk/i;

/**
 * Inferência de shell mobile no SSR (UA + Client Hint).
 * Alinha o 1º HTML ao celular para `useIsMobileShell` não hidratar em
 * desktop e depois remountar Funil/Agenda em modo touch.
 */
export function detectMobileShellFromHeaders(h: Headers): boolean {
  const ch = h.get('sec-ch-ua-mobile');
  if (ch === '?1') return true;
  if (ch === '?0') return false;

  const ua = h.get('user-agent') ?? '';
  if (MOBILE_UA_RE.test(ua)) return true;

  // Alguns proxies mandam a largura do viewport (Client Hints).
  const widthRaw = h.get('sec-ch-viewport-width') ?? h.get('viewport-width');
  const width = widthRaw ? Number.parseInt(widthRaw, 10) : NaN;
  if (Number.isFinite(width) && width > 0) {
    return width <= MOBILE_SHELL_MAX_WIDTH_PX;
  }

  return false;
}
