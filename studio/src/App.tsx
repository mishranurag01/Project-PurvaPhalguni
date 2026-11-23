import React, { Suspense, lazy } from "react";
import { AuthGate } from "./AuthGate";
import { Dashboard } from "../../src/components/admin/AdminDashboardView";
export { Dashboard } from "../../src/components/admin/AdminDashboardView";
const StudioWorkspace = lazy(() =>
  import("./StudioWorkspace").then(module => ({ default: module.StudioWorkspace })),
);
export function StudioApp() {
  return (
    <AuthGate>
      {(user, onSignOut) => (
        <Suspense fallback={<main className="access-screen"><p role="status">Opening Studio…</p></main>}>
          <StudioWorkspace user={user} onSignOut={onSignOut} />
        </Suspense>
      )}
    </AuthGate>
  );
}
export { AuthGate, AccessScreen } from "../../src/components/admin/AdminAccessGate";
