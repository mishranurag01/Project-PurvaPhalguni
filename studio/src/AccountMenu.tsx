import React, { useEffect, useRef, useState } from "react";
import type { Identity } from "./session";
import { PracticeStore } from "../../src/services/store";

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
  const settings = useRef<HTMLAnchorElement>(null);
  const close = (restore = false) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    settings.current?.focus();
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
        {user.name.slice(0, 1).toUpperCase()}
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
          <a
            href="#/settings"
            ref={settings}
            onClick={(event) => {
              if (PracticeStore.hasPendingAdministration) {
                event.preventDefault();
                window.dispatchEvent(new Event("admin-navigation-blocked"));
                close(true);
                return;
              }
              close();
            }}
          >
            Settings
          </a>
          <button
            type="button"
            onClick={() => {
              close();
              void onSignOut();
            }}
          >
            Sign out
          </button>
        </section>
      )}
    </div>
  );
}
