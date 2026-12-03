import React from 'react';
import { AlertCircle, Inbox, LoaderCircle, ShieldAlert } from 'lucide-react';

/** Small, static feedback surface shared by the existing Studio screens. */
export function WorkspaceState({ kind = 'empty', title, children }: {
  kind?: 'loading' | 'empty' | 'error' | 'permission';
  title: string;
  children?: React.ReactNode;
}) {
  const Icon = { loading: LoaderCircle, empty: Inbox, error: AlertCircle, permission: ShieldAlert }[kind];
  return <div className={`workspace-state state-${kind}`} role={kind === 'error' || kind === 'permission' ? 'alert' : kind === 'loading' ? 'status' : undefined}>
    <Icon aria-hidden="true" size={22} />
    <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
  </div>;
}
