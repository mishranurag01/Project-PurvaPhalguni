import React from "react";
import { AuthGate } from "./AdminAccessGate";
import { UnifiedAdminWorkspace } from "./UnifiedAdminWorkspace";
export function WebsiteAdmin({ onExit }: { onExit: () => void }) {
  return <AuthGate>{() => <UnifiedAdminWorkspace onExit={onExit} />}</AuthGate>;
}
