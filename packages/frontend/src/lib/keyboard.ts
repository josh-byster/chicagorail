/**
 * Raise the on-screen keyboard now for a text field that mounts a moment later.
 *
 * iOS Safari shows the keyboard only for a focus() made during the tap itself.
 * A field that appears after a navigation (a view transition, a router update)
 * is focused too late: it gets the caret but no keyboard, so the person has to
 * tap it again. Focusing a hidden input during the tap raises the keyboard, and
 * iOS keeps it up when focus then moves to the real field.
 *
 * Call from the tap's event handler. The stand-in removes itself once focus
 * moves on, or after `timeoutMs` if nothing takes focus.
 */
export function holdKeyboard(timeoutMs = 1500): void {
  const proxy = document.createElement('input');
  proxy.type = 'text';
  proxy.tabIndex = -1;
  proxy.setAttribute('aria-hidden', 'true');
  // 16px keeps iOS from zooming in on focus; fixed at the top keeps the page from scrolling
  Object.assign(proxy.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '1px',
    height: '1px',
    opacity: '0',
    border: '0',
    padding: '0',
    fontSize: '16px',
    pointerEvents: 'none',
  });
  document.body.appendChild(proxy);

  const remove = () => {
    window.clearTimeout(timer);
    proxy.remove();
  };
  const timer = window.setTimeout(remove, timeoutMs);
  proxy.addEventListener('blur', remove, { once: true });
  proxy.focus({ preventScroll: true });
}
