import React from 'react';

/** Manual-activation tabs: arrows move focus; Enter/Space selects. Panels stay mounted. */
export function ContextTabs({ id, label, tabs, active, onSelect }: {
  id: string;
  label: string;
  tabs: readonly { id: string; label: string }[];
  active: string;
  onSelect: (id: string) => void;
}) {
  return <div className="context-tabs" role="tablist" aria-label={label} onKeyDown={event => {
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const current = controls.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    const next = event.key === 'ArrowRight' ? (current + 1) % controls.length
      : event.key === 'ArrowLeft' ? (current - 1 + controls.length) % controls.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? controls.length - 1 : -1;
    if (next >= 0) { event.preventDefault(); controls[next].focus(); }
  }}>
    {tabs.map(tab => <button key={tab.id} type="button" role="tab" id={`${id}-tab-${tab.id}`} aria-controls={`${id}-panel-${tab.id}`} aria-selected={active === tab.id} tabIndex={active === tab.id ? 0 : -1} onClick={() => onSelect(tab.id)}>{tab.label}</button>)}
  </div>;
}
