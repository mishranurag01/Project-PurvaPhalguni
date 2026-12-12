import { useLayoutEffect, useRef } from 'react';

/** Keep modal keyboard focus inside the dialog, then restore a usable origin. */
export function useDialogFocus(open: boolean, onEscape?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')).filter(el => el.getClientRects().length > 0);
    (controls()[0] || dialog).focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && escape.current) { event.preventDefault(); escape.current(); }
      if (event.key !== 'Tab') return;
      const list = controls();
      const first = list[0], last = list[list.length - 1];
      if (!first) { event.preventDefault(); dialog.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    const contain = (event: FocusEvent) => {
      if (!dialog.contains(event.target as Node)) (controls()[0] || dialog).focus();
    };
    document.addEventListener('keydown', keydown);
    document.addEventListener('focusin', contain);
    return () => {
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('focusin', contain);
      const target = previous?.isConnected && previous !== document.body ? previous : Array.from(document.querySelectorAll<HTMLElement>('header a[href], header button, main a[href], main button')).find(node => node.getClientRects().length > 0);
      target?.focus();
    };
  }, [open]);
  return ref;
}
