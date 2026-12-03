import React from 'react';

export function AccessibleSwitch({ checked, onChange, label, disabled = false }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label}
    className="studio-switch" disabled={disabled} onClick={() => onChange(!checked)}>
    <span className="studio-switch-track" aria-hidden="true"><span className="studio-switch-thumb" /></span>
    <span className="studio-switch-copy"><span>{label}</span><strong>{checked ? 'On' : 'Off'}</strong></span>
  </button>;
}
