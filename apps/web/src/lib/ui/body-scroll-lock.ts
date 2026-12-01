/** Contador para overlays empilhados — só libera quando o último fecha. */
let lockCount = 0;
let prevHtmlOverflow = '';
let prevBodyOverflow = '';
let prevBodyTouchAction = '';
let prevHtmlOverscroll = '';
let pageHideBound = false;

function onPageHide() {
  lockCount = 0;
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  document.body.style.touchAction = '';
  document.documentElement.style.overscrollBehavior = '';
}

/** Trava scroll/pan do documento (ex.: modal mobile aberto). */
export function lockBodyScroll(): () => void {
  const html = document.documentElement;
  const body = document.body;

  if (!pageHideBound) {
    pageHideBound = true;
    window.addEventListener('pagehide', onPageHide);
  }

  if (lockCount === 0) {
    prevHtmlOverflow = html.style.overflow;
    prevBodyOverflow = body.style.overflow;
    prevBodyTouchAction = body.style.touchAction;
    prevHtmlOverscroll = html.style.overscrollBehavior;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.touchAction = 'none';
    html.style.overscrollBehavior = 'none';
  }
  lockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount > 0) return;
    html.style.overflow = prevHtmlOverflow;
    body.style.overflow = prevBodyOverflow;
    body.style.touchAction = prevBodyTouchAction;
    html.style.overscrollBehavior = prevHtmlOverscroll;
  };
}
