/* =========================================================
   TYPES & INTERFACES
========================================================= */
export type ServiceWorkerIncomingMessage =
  | { type: "SW_ACTIVATED"; version?: string }
  | { type: "SW_UPDATE_READY"; version?: string }
  | { type: "SW_VERSION"; version?: string }
  | { type: string; [key: string]: unknown };

export interface SkipWaitingMessage {
  type: "SKIP_WAITING";
}

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

/* =========================================================
   STATE & MAIN EXPORT
========================================================= */
let serviceWorkerRefreshing = false;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

export function setupServiceWorker(): void {
  if (!("serviceWorker" in navigator)) {
    console.warn("[SW] Service workers are not supported.");
    return;
  }

  let hadController = Boolean(navigator.serviceWorker.controller);

  window.addEventListener("beforeinstallprompt", (event: Event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    window.dispatchEvent(new CustomEvent("pwa:install-ready"));
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    window.dispatchEvent(new CustomEvent("pwa:installed"));
  });

  const register = async (): Promise<void> => {
    try {
      const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env || {};
      const variant = String(env.VITE_APP_VARIANT || "")
        .trim()
        .toLowerCase();
      const pathPrefix =
        variant && window.location.pathname.startsWith(`/${variant}/`) ? `/${variant}` : "";
      const workerUrl = `${pathPrefix}/service-worker.js`;
      const scope = pathPrefix ? `${pathPrefix}/` : "/";

      const registration = await navigator.serviceWorker.register(workerUrl, {
        scope,
        updateViaCache: "none",
      });

      try {
        await registration.update();
      } catch (error: unknown) {
        console.warn("[SW] Update check failed:", error);
      }

      if (registration.waiting) {
        window.dispatchEvent(
          new CustomEvent("pwa:update-ready", {
            detail: { variant: variant || "main", buildId: "waiting" },
          })
        );
        requestServiceWorkerActivation(registration.waiting);
      }

      registration.addEventListener("updatefound", () => {
        const newWorker = registration.installing;
        if (!newWorker) {
          return;
        }

        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            window.dispatchEvent(
              new CustomEvent("pwa:update-ready", {
                detail: { variant: variant || "main", buildId: "new" },
              })
            );
            requestServiceWorkerActivation(newWorker);
          }
        });
      });
    } catch (error: unknown) {
      console.error("[SW] Registration failed:", error);
    }
  };

  if (document.readyState === "complete") {
    void register();
  } else {
    window.addEventListener("load", () => void register(), { once: true });
  }

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (serviceWorkerRefreshing) {
      return;
    }
    serviceWorkerRefreshing = true;
    window.location.reload();
  });

  navigator.serviceWorker.addEventListener("message", handleServiceWorkerMessage);
}

/* =========================================================
   HELPER FUNCTIONS
========================================================= */
export async function triggerInstallPrompt(): Promise<boolean> {
  if (!deferredInstallPrompt) {
    return false;
  }

  try {
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    return choice.outcome === "accepted";
  } catch {
    deferredInstallPrompt = null;
    return false;
  }
}

function requestServiceWorkerActivation(worker: ServiceWorker | null): void {
  if (!worker) {
    return;
  }
  const message: SkipWaitingMessage = { type: "SKIP_WAITING" };
  worker.postMessage(message);
}

function handleServiceWorkerMessage(event: MessageEvent<ServiceWorkerIncomingMessage>): void {
  const data = event.data;
  if (!data?.type) {
    return;
  }

  switch (data.type) {
    case "SW_ACTIVATED":
      window.dispatchEvent(
        new CustomEvent("pwa:activated", {
          detail: { version: data.version, buildId: data.version },
        })
      );
      break;
    case "SW_UPDATE_READY":
      window.dispatchEvent(
        new CustomEvent("pwa:update-ready", {
          detail: { version: data.version, buildId: data.version },
        })
      );
      break;
    case "SW_VERSION":
      window.dispatchEvent(
        new CustomEvent("pwa:version", {
          detail: { version: data.version, buildId: data.version },
        })
      );
      break;
  }
}
