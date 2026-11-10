import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { AdministrationNavigation } from './Navigation';
import type { AdminFeature } from '../../src/shared/adminFeatures';

/** Native modal dialog provides focus containment and makes background controls inert. */
export function AdministrationDrawer({ open, active, onClose, onNavigate }: {
  open: boolean;
  active?: AdminFeature;
  onClose: () => void;
  onNavigate: React.MouseEventHandler<HTMLAnchorElement>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current!;
    const trigger = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    const desktop = window.matchMedia('(min-width: 1024px)');
    const resized = () => { if (desktop.matches) onClose(); };
    desktop.addEventListener('change', resized);
    return () => {
      desktop.removeEventListener('change', resized);
      element.close();
      document.body.style.overflow = overflow;
      if (trigger?.isConnected && trigger.getClientRects().length) trigger.focus();
    };
  }, [open, onClose]);
  return <dialog ref={dialog} id="studio-admin-drawer" className="administration-drawer" aria-labelledby="drawer-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    } }}>
    <header><h2 id="drawer-title">Studio administration</h2><button type="button" aria-label="Close administration" autoFocus onClick={onClose}><X aria-hidden="true" size={20} /></button></header>
    <AdministrationNavigation active={active} onNavigate={event => { onNavigate(event); onClose(); }} />
  </dialog>;
}
