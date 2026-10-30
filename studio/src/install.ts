import { useEffect, useState } from "react";
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
export function allowedStudioOrigin(origin: string) {
  const url = new URL(origin);
  const extras = (import.meta.env?.VITE_STUDIO_ALLOWED_ORIGINS || "")
    .split(",")
    .filter(Boolean);
  return (
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    origin === "https://studio.purvaphalguni.com" ||
    extras.includes(origin)
  );
}
export async function registerStudioWorker() {
  if (!("serviceWorker" in navigator) || !allowedStudioOrigin(location.origin))
    return "Install worker is unavailable on this origin.";
  if (import.meta.env.DEV)
    return "Use the separate built Studio preview to check installation.";
  const registration = await navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    type: "module",
    updateViaCache: "none",
  });
  void registration.update().catch(() => {
    /* Retry on next online launch. */
  });
  return "Public shell worker registered. Updates apply after app windows close.";
}
export function useInstall() {
  const [event, setEvent] = useState<InstallPrompt | null>(null);
  const [message, setMessage] = useState("");
  const [standalone, setStandalone] = useState(
    () => window.matchMedia("(display-mode: standalone)").matches,
  );
  useEffect(() => {
    const ready = (event: Event) => {
      event.preventDefault();
      setEvent(event as InstallPrompt);
    };
    const installed = () => {
      setStandalone(true);
      setEvent(null);
      setMessage("Studio installed.");
    };
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    void registerStudioWorker()
      .then(setMessage)
      .catch(() =>
        setMessage(
          "Public shell worker could not be installed. The online app remains available.",
        ),
      );
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return {
    available: !!event,
    standalone,
    message,
    prompt: async () => {
      if (!event) return;
      try {
        await event.prompt();
        const result = await event.userChoice;
        setMessage(
          result.outcome === "accepted"
            ? "Installation accepted."
            : "Installation dismissed. You can use the browser menu later.",
        );
      } catch {
        setMessage(
          "Installation is not available yet. Use the browser menu when offered.",
        );
      }
      setEvent(null);
    },
  };
}
