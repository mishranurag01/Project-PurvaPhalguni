import React, { useEffect, useRef } from 'react';

/** Read-only booking detail sheet; native modal focus containment and Escape dismissal. */
export function BookingDetailsDialog({ children, onClose, label = "Booking details", centered = false }: { children: React.ReactNode; onClose: () => void; label?: string; centered?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement as HTMLElement | null;
    const main = document.querySelector<HTMLElement>('.studio-main');
    const bodyOverflow = document.body.style.overflow;
    const mainOverflow = main?.style.overflow;
    document.body.style.overflow = 'hidden';
    if (main) main.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = bodyOverflow;
      if (main) main.style.overflow = mainOverflow || '';
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={ref} className={`booking-details-dialog${centered ? " admin-centered-dialog" : ""}`} aria-label={label} onKeyDown={event => {
    if (event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')).filter(element => element.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (first && ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last))) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
  }}>{children}</dialog>;
}

/** The same native focus/scroll boundary also hosts the legacy centered administration forms. */
export const AdminModalDialog = BookingDetailsDialog;
