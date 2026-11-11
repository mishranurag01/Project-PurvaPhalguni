import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, Settings } from 'lucide-react';
import type { Identity } from "./session";
import { PracticeStore } from "../../src/services/store";
import { hasStudioDraftsPending, readStudioAppearance, setStudioAppearance, subscribeStudioAppearance, type StudioAppearance } from './appearance';

/** Disclosure navigation: native Tab order, no simulated application-menu roles. */
export function AccountMenu({
  user,
  onSignOut,
}: {
  user: Identity;
  onSignOut: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [appearance, setAppearance] = useState<StudioAppearance>(() => readStudioAppearance());
  useEffect(() => subscribeStudioAppearance(setAppearance), []);
  const close = (restore = false) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    document.getElementById('studio-appearance')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div
      className="account-control"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) close();
      }}
    >
      <button
        type="button"
        className="account-link"
        ref={trigger}
        aria-label="Account menu"
        aria-expanded={open}
        aria-controls="studio-account-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span><ChevronDown size={12} aria-hidden="true" />
      </button>
      {open && (
        <section
          id="studio-account-menu"
          className="account-menu"
          aria-label="Account menu"
        >
          <h2>Account information</h2>
          <p>{user.name}</p>
          <p>{user.email || user.uid}</p>
          <label className="appearance-control" htmlFor="studio-appearance">
            <span>Appearance</span>
            <select id="studio-appearance" value={appearance} onChange={(event) => setStudioAppearance(event.target.value as StudioAppearance)}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </label>
          <a
            href="#/settings"
            onClick={(event) => {
              if (PracticeStore.hasPendingAdministration || hasStudioDraftsPending()) {
                event.preventDefault();
                window.dispatchEvent(new Event("admin-navigation-blocked"));
                close(true);
                return;
              }
              close();
            }}
          >
            <Settings size={17} aria-hidden="true" /><span>Settings</span>
          </a>
          <button
            type="button"
            onClick={() => {
              close();
              void onSignOut();
            }}
          >
            <LogOut size={17} aria-hidden="true" /><span>Sign out</span>
          </button>
        </section>
      )}
    </div>
  );
}
