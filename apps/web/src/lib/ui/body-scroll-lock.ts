/** Trava scroll/pan do documento (ex.: modal mobile aberto). */
export function lockBodyScroll(): () => void {
  const html = document.documentElement;
  const body = document.body;
  const prev = {
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    bodyTouchAction: body.style.touchAction,
    htmlOverscroll: html.style.overscrollBehavior,
  };
  html.style.overflow = 'hidden';
  body.style.overflow = 'hidden';
  body.style.touchAction = 'none';
  html.style.overscrollBehavior = 'none';
  return () => {
    html.style.overflow = prev.htmlOverflow;
    body.style.overflow = prev.bodyOverflow;
    body.style.touchAction = prev.bodyTouchAction;
    html.style.overscrollBehavior = prev.htmlOverscroll;
  };
}
