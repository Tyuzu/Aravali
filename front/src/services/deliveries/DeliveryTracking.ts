import { createElement } from "../../components/createElement.js";
import Datex from "../../components/base/Datex.js";
import Button from "../../components/base/Button.js";
import { createMainLayout } from "../../components/layout/mainLayout.js";
import { createAsideContent } from "../../components/layout/asideLayout.js";
import { adspace } from "../../services/ads/newads.js";
import { navigate } from "../../routes/navigate.js";
import {
  fetchDeliveryTracking,
  fetchDeliveryEvents,
  fetchStatusHistory,
  getProofOfDelivery,
} from "../../services/deliveries/deliveriesApi.js";
import Notify from "../../components/ui/Notify.js";
import { createSandboxedMapIframe } from "../../utils/secureFrame.js";

// Interface definitions
interface CurrentLocation {
  lat?: number | string;
  lng?: number | string;
  [key: string]: unknown;
}

interface DeliveryTrackingData {
  status?: string;
  current_location?: CurrentLocation;
  eta?: string | number;
  estimated_arrival?: string | number;
  [key: string]: unknown;
}

interface DeliveryEvent {
  created_at?: string | number;
  timestamp?: string | number;
  status?: string;
  event_type?: string;
  description?: string;
  [key: string]: unknown;
}

interface ProofOfDelivery {
  url?: string;
  timestamp?: string | number;
  recipient_name?: string;
  notes?: string;
  [key: string]: unknown;
}

interface DeliveryEventsResponse {
  events?: DeliveryEvent[];
}
interface DeliveryHistoryResponse {
  history?: DeliveryEvent[];
}

let trackingPollTimer: number | null = null;

function stopTrackingPolling(): void {
  if (trackingPollTimer !== null) {
    window.clearInterval(trackingPollTimer);
    trackingPollTimer = null;
  }
}

export async function DeliveryTracking(
  container: HTMLElement | null,
  deliveryId: string | number,
  isLoggedIn?: boolean
): Promise<void> {
  const contentContainer =
    container && typeof container === "object" && container.nodeType ? container : null;

  if (!contentContainer) {
    console.error("DeliveryTracking: Missing DOM container element.");
    return;
  }

  stopTrackingPolling();
  contentContainer.replaceChildren();
  const PAGE_NAME = "delivery-tracking";

  // --- ASIDE & QUICK ACTIONS ---
  const actionButtons = [
    Button({
      title: "← Back to Deliveries",
      id: "btn-back",
      events: { click: () => navigate("/deliveries") },
      classes: "buttonx secondary",
    }),
    Button({
      title: "Refresh Status",
      id: "btn-refresh",
      events: { click: () => DeliveryTracking(container, deliveryId, isLoggedIn) },
      classes: "buttonx primary",
    }),
  ];

  const actionsWrapper = createElement("div", { class: "aside-actions-group" }, actionButtons);

  const sidebarAd = adspace("aside", PAGE_NAME, {
    layout: "vertical",
    width: 300,
    height: 250,
    refreshInterval: 30000,
  });

  const asideContent = createAsideContent({
    title: "Tracking Actions",
    sections: [
      {
        title: "Actions",
        content: actionsWrapper,
        className: "aside-actions-section",
      },
      {
        content: sidebarAd,
        className: "aside-ad-section",
      },
    ],
    showAd: false, // Handled directly via custom section
    page: PAGE_NAME,
  });

  // --- MAIN LAYOUT HEADER ---
  const mainHeader = [
    createElement("div", { class: "tracking-header-title" }, [
      createElement("h1", {}, [`Live Tracking - Order #${deliveryId}`]),
    ]),
    adspace("inbody", PAGE_NAME, {
      layout: "horizontal",
      width: 728,
      height: 90,
      refreshInterval: 45000,
    }),
  ];

  const layout = createMainLayout({
    mainContent: mainHeader,
    asideContent,
    pageClass: "delivery-tracking-page",
  });

  contentContainer.append(layout);
  const mainElement = layout.querySelector(".layout-main");

  if (!mainElement) {
    console.error("DeliveryTracking: Main layout container element missing.");
    return;
  }

  const pageWrapper = createElement("div", { class: "tracking-container" }, [
    createElement("div", { class: "tracking-loading" }, ["Fetching tracking details..."]),
  ]);

  mainElement.append(pageWrapper);

  try {
    // Fetch tracking details and events concurrently
    const [trackingData, eventsData, statusHistory, proofData] = await Promise.allSettled([
      fetchDeliveryTracking<DeliveryTrackingData>(deliveryId),
      fetchDeliveryEvents<DeliveryEvent[] | DeliveryEventsResponse>(deliveryId),
      fetchStatusHistory<DeliveryEvent[] | DeliveryHistoryResponse>(deliveryId),
      getProofOfDelivery(deliveryId),
    ]);

    if (
      [trackingData, eventsData, statusHistory, proofData].some(
        (result) => result.status === "rejected"
      )
    ) {
      Notify("Some live tracking data could not be loaded.", { type: "warning" });
    }

    const tracking: DeliveryTrackingData =
      trackingData.status === "fulfilled" ? trackingData.value : {};

    const eventsValue = eventsData.status === "fulfilled" ? eventsData.value : [];
    const events: DeliveryEvent[] = Array.isArray(eventsValue)
      ? eventsValue
      : (eventsValue.events ?? []);

    const historyValue = statusHistory.status === "fulfilled" ? statusHistory.value : [];
    const history: DeliveryEvent[] = Array.isArray(historyValue)
      ? historyValue
      : (historyValue.history ?? []);

    const proofList: ProofOfDelivery[] =
      proofData.status === "fulfilled" && Array.isArray(proofData.value) ? proofData.value : [];
    const proof = proofList.length > 0 ? proofList[proofList.length - 1] : null;

    pageWrapper.replaceChildren();

    const currentStatus = (tracking.status || "CREATED").toUpperCase();

    // --- 1. VISUAL STEPPER TIMELINE ---
    const steps = ["CREATED", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"];
    const currentStepIndex = steps.indexOf(currentStatus);

    const stepper = createElement(
      "div",
      { class: "tracking-stepper" },
      steps.map((step, idx) => {
        const isCompleted = idx <= currentStepIndex && currentStatus !== "CANCELLED";
        const stepClass = `stepper-step ${isCompleted ? "completed" : "pending"}`;
        return createElement("div", { class: stepClass }, [step.replace("_", " ")]);
      })
    );

    // --- 2. SUMMARY PANEL ---
    const summaryPanel = createElement("div", { class: "tracking-summary-panel" }, [
      createElement("div", { class: "summary-row" }, [
        createElement("span", { class: "label" }, ["Current Status:"]),
        createElement("span", { class: `status-badge status-${currentStatus.toLowerCase()}` }, [
          currentStatus,
        ]),
      ]),
      createElement("div", { class: "summary-row" }, [
        createElement("span", { class: "label" }, ["Current Coordinates:"]),
        createElement("span", { class: "value" }, [
          tracking.current_location
            ? `${tracking.current_location.lat}, ${tracking.current_location.lng}`
            : "Awaiting location lock...",
        ]),
      ]),
      createElement("div", { class: "summary-row" }, [
        createElement("span", { class: "label" }, ["Estimated Arrival:"]),
        createElement("span", { class: "value" }, [
          (() => {
            const etaValue = tracking.estimated_arrival || tracking.eta;
            const etaDate = etaValue ? new Date(etaValue) : null;
            return etaDate && Number.isFinite(etaDate.getTime())
              ? Datex(etaValue, true)
              : "Calculating ETA...";
          })(),
        ]),
      ]),
    ]);

    // --- 3. LIVE MAP PLACEHOLDER ---
    const mapLat = Number(tracking.current_location?.lat);
    const mapLng = Number(tracking.current_location?.lng);
    const hasMapCoordinates =
      Number.isFinite(mapLat) && Number.isFinite(mapLng) && !(mapLat === 0 && mapLng === 0);
    const mapSection = createElement("div", { class: "tracking-map-wrapper" }, [
      createElement("div", { class: "map-content" }, [
        createElement("p", { class: "map-title" }, [
          currentStatus === "IN_TRANSIT" ? "🛰️ Live GPS Tracking Active" : "📍 Route Map Overview",
        ]),
        hasMapCoordinates
          ? createSandboxedMapIframe(
              `https://www.openstreetmap.org/export/embed.html?bbox=${mapLng - 0.05}%2C${mapLat - 0.05}%2C${mapLng + 0.05}%2C${mapLat + 0.05}&layer=mapnik&marker=${mapLat}%2C${mapLng}`,
              "Live delivery tracking map",
              420
            )
          : createElement("span", { class: "map-subtitle" }, ["Live map coordinates unavailable."]),
      ]),
    ]);

    // --- 4. COMBINED TIMELINE & ACTIVITY LOGS ---
    const historyList = createElement("div", { class: "tracking-history-list" });

    if (history.length === 0 && events.length === 0) {
      historyList.appendChild(
        createElement("div", { class: "empty-history" }, ["No status updates recorded yet."])
      );
    } else {
      const safeLogTime = (log: DeliveryEvent) => {
        const time = new Date(log.created_at || log.timestamp || 0).getTime();
        return Number.isFinite(time) ? time : 0;
      };
      const combinedLogs = [...history, ...events].sort((a, b) => safeLogTime(b) - safeLogTime(a));

      combinedLogs.forEach((log) => {
        historyList.appendChild(
          createElement("div", { class: "history-item" }, [
            createElement("div", { class: "history-timestamp" }, [
              (() => {
                const raw = log.created_at || log.timestamp;
                const date = raw ? new Date(raw) : null;
                return date && Number.isFinite(date.getTime())
                  ? Datex(raw, true)
                  : "Date unavailable";
              })(),
            ]),
            createElement("div", { class: "history-event" }, [
              log.status || log.event_type || "Event logged",
            ]),
            log.description
              ? createElement("div", { class: "history-desc" }, [log.description])
              : "",
          ])
        );
      });
    }

    const historySection = createElement("div", { class: "tracking-section" }, [
      createElement("h3", { class: "section-title" }, ["Activity History"]),
      historyList,
    ]);

    // --- 5. PROOF OF DELIVERY PANEL ---
    let proofSection: HTMLElement | null = null;
    if (proof && proof.url) {
      proofSection = createElement("div", { class: "tracking-section proof-section" }, [
        createElement("h3", { class: "section-title" }, ["Proof of Delivery"]),
        createElement("div", { class: "proof-content" }, [
          createElement("img", {
            src: proof.url,
            alt: "Proof of Delivery",
            class: "proof-image",
            events: { click: () => window.open(proof.url, "_blank") },
          }),
          createElement(
            "div",
            { class: "proof-details" },
            [
              proof.recipient_name
                ? createElement("p", {}, [
                    createElement("strong", {}, ["Received By: "]),
                    proof.recipient_name,
                  ])
                : "",
              proof.timestamp
                ? createElement("p", {}, [
                    createElement("strong", {}, ["Signed At: "]),
                    Datex(proof.timestamp, true),
                  ])
                : "",
              proof.notes
                ? createElement("p", { class: "proof-notes" }, [
                    createElement("strong", {}, ["Notes: "]),
                    proof.notes,
                  ])
                : "",
            ].filter(Boolean)
          ),
        ]),
      ]);
    }

    pageWrapper.append(stepper, summaryPanel, mapSection, historySection);
    if (proofSection) {
      pageWrapper.append(proofSection);
    }

    if (!["DELIVERED", "CANCELLED"].includes(currentStatus)) {
      trackingPollTimer = window.setInterval(() => {
        if (!document.contains(contentContainer)) {
          stopTrackingPolling();
          return;
        }
        void DeliveryTracking(container, deliveryId, isLoggedIn);
      }, 15000);
    }
  } catch (err: unknown) {
    Notify("Failed to load live tracking data. Please try again later.", { type: "error" });
    pageWrapper.replaceChildren(
      createElement("div", { class: "tracking-error" }, [
        err instanceof Error ? err.message : "Failed to load live tracking data.",
      ])
    );
  }
}

export default DeliveryTracking;
