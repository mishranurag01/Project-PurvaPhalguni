import React from "react";
import { createRoot } from "react-dom/client";
import { StudioApp } from "./App";
import "../../src/index.css";
import "./studio.css";
import "./editorial.css";
import { subscribeStudioAppearance } from './appearance';
subscribeStudioAppearance(() => {});
class StudioBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="access-screen">
        <section className="access-card">
          <h1>Studio unavailable</h1>
          <p role="alert">
            The workspace could not render. Reload to verify your session again.
            No offline write was queued.
          </p>
          <button onClick={() => location.reload()}>Reload Studio</button>
        </section>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("studio-root")!).render(
  <React.StrictMode>
    <StudioBoundary>
      <StudioApp />
    </StudioBoundary>
  </React.StrictMode>,
);
