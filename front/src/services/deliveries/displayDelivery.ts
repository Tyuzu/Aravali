import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import Datex from "../../components/base/Datex.js";
import Notify from "../../components/ui/Notify.js";
import { navigate } from "../../routes/navigate.js";
import { createMainLayout } from "../../components/layout/mainLayout.js";
import { createAsideContent } from "../../components/layout/asideLayout.js";
import { adspace } from "../ads/newsda.js";
import {
  fetchDeliveryById,
  fetchDeliveryTracking,
  fetchDeliveryEvents,
  fetchStatusHistory,
  getProofOfDelivery,
  cancelDelivery,
  claimDelivery,
  fetchDriverProfile,
  updateDeliveryLifecycle,
} from "../../services/deliveries/deliveriesApi.js";
import { confirmDeliveryAction, requestDeliveryOTP } from "./deliveryDialogs.js";
import { createSandboxedMapIframe } from "../../utils/secureFrame.js";

// Interface definitions
interface DeliveryLocation {
  address?: string;
}

interface CurrentLocation {
  lat?: number | string;
  lng?: number | string;
  [key: string]: unknown;
}

interface DeliveryItem {
  deliveryid?: string | number;
  id?: string | number;
  status?: string;
  payout?: number | string;
  pickup_loc?: DeliveryLocation;
  pickup_contact?: string;
  dropoff_loc?: DeliveryLocation;
  dropoff_contact?: string;
  vehicle_type?: string;
  created_at?: string | number;
  handover_otp?: string;
  courier_name?: string;
  courier_id?: string | number;
  userid?: string;
  driverid?: string;
  receiver_id?: string;
  [key: string]: unknown;
}

interface DeliveryTracking {
  status?: string;
  eta?: string | number;
  estimated_arrival?: string | number;
  current_location?: CurrentLocation;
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
  [key: string]: unknown;
}

interface DeliveryEventsResponse {
  events?: DeliveryEvent[];
  [key: string]: unknown;
}

interface DeliveryHistoryResponse {
  history?: DeliveryEvent[];
  [key: string]: unknown;
}

interface DisplayDeliveryOptions {
  userRole?: string;
  [key: string]: unknown;
}

export async function displayDelivery(
  container: HTMLElement | null,
  deliveryId: string | number,
  options: DisplayDeliveryOptions = {}
): Promise<void> {
  const contentContainer =
    container && typeof container === "object" && container.nodeType ? container : null;

  if (!contentContainer) {
    console.error("displayDelivery: Missing DOM container element.");
    return;
  }

  contentContainer.replaceChildren();
  const PAGE_NAME = "delivery-detail";
  let userRole: "sender" | "courier" = "sender";

  // --- 1. ASIDE LAYOUT ---
  const actionButtons = [
    Button({
      title: "← Back to Deliveries",
      id: "btn-back-del",
      events: { click: () => navigate("/deliveries") },
      classes: "buttonx secondary",
    }),
  ];

  if (userRole === "sender") {
    actionButtons.push(
      Button({
        title: "Create New Delivery",
        id: "btn-crt-del",
        events: { click: () => navigate("/delivery/create") },
        classes: "buttonx primary",
      })
    );
  }

  actionButtons.push(
    Button({
      title: "Refresh View",
      id: "btn-refresh-del",
      events: { click: () => displayDelivery(container, deliveryId, options) },
      classes: "buttonx primary",
    })
  );

  const actionsWrapper = createElement("div", { class: "aside-actions-group" }, actionButtons);

  const sidebarAd = adspace("aside", PAGE_NAME, {
    layout: "vertical",
    width: 300,
    height: 250,
    refreshInterval: 30000,
  });

  const asideContent = createAsideContent({
    title: "Delivery Actions",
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

  // --- 2. MAIN LAYOUT HEADER ---
  const mainHeader = [
    createElement("header", { class: "delivery-detail-header-row" }, [
      createElement("h1", {}, [`Delivery Tracking & Details - Order #${deliveryId}`]),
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
    pageClass: "delivery-detail-page",
  });

  contentContainer.append(layout);
  const mainElement = layout.querySelector("main") || layout.querySelector(".layout-main");

  if (!mainElement) {
    console.error("displayDelivery: Main layout container element missing.");
    return;
  }

  const pageWrapper = createElement("div", { class: "delivery-details-container" }, [
    createElement("div", { class: "deliveries-loading", role: "status", "aria-live": "polite" }, [
      "Fetching delivery details and live tracking...",
    ]),
  ]);

  mainElement.append(pageWrapper);

  // --- 3. CONCURRENT DATA FETCHING ---
  try {
    const [itemRes, trackingRes, eventsRes, historyRes, proofRes, driverProfileRes] =
      await Promise.allSettled([
        fetchDeliveryById(deliveryId),
        fetchDeliveryTracking<DeliveryTracking>(deliveryId),
        fetchDeliveryEvents<DeliveryEvent[] | DeliveryEventsResponse>(deliveryId),
        fetchStatusHistory<DeliveryEvent[] | DeliveryHistoryResponse>(deliveryId),
        getProofOfDelivery(deliveryId),
        fetchDriverProfile().catch(() => null),
      ]);

    pageWrapper.replaceChildren();

    if (
      [trackingRes, eventsRes, historyRes, proofRes].some((result) => result.status === "rejected")
    ) {
      Notify("Some live tracking information could not be loaded.", { type: "warning" });
    }

    const item: DeliveryItem = itemRes.status === "fulfilled" ? itemRes.value : {};
    const currentUser = (() => {
      try {
        const stored = JSON.parse(localStorage.getItem("user") || "null") as {
          userid?: string;
          id?: string;
          userId?: string;
        } | null;
        return (
          stored?.userid || stored?.userId || stored?.id || localStorage.getItem("__userid__") || ""
        );
      } catch {
        return localStorage.getItem("__userid__") || "";
      }
    })();
    const profile =
      driverProfileRes.status === "fulfilled" && driverProfileRes.value
        ? (driverProfileRes.value as { driverid?: string | number })
        : null;
    const driverIdentity = profile?.driverid ? String(profile.driverid) : "";
    const assignedIdentity = String(item.driverid ?? item.courier_id ?? "");
    if (item.userid && currentUser && String(item.userid) === currentUser) {
      userRole = "sender";
    } else if (
      assignedIdentity &&
      (assignedIdentity === driverIdentity || assignedIdentity === currentUser)
    ) {
      userRole = "courier";
    }
    const tracking: DeliveryTracking = trackingRes.status === "fulfilled" ? trackingRes.value : {};

    const eventsValue = eventsRes.status === "fulfilled" ? eventsRes.value : [];
    const events: DeliveryEvent[] = Array.isArray(eventsValue)
      ? eventsValue
      : (eventsValue.events ?? []);

    const historyValue = historyRes.status === "fulfilled" ? historyRes.value : [];
    const history: DeliveryEvent[] = Array.isArray(historyValue)
      ? historyValue
      : (historyValue.history ?? []);

    const proofList: ProofOfDelivery[] =
      proofRes.status === "fulfilled" && Array.isArray(proofRes.value) ? proofRes.value : [];
    const proof = proofList.length > 0 ? proofList[proofList.length - 1] : null;

    const currentStatus = (item.status || tracking.status || "CREATED").toUpperCase();
    const statusClass = `status-badge status-${currentStatus.toLowerCase()}`;
    const id = item.deliveryid ?? item.id ?? deliveryId;

    // --- 4. STEPPER TIMELINE ---
    const steps = ["CREATED", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"];
    const currentStepIndex = steps.indexOf(currentStatus);

    const stepperNode = createElement(
      "nav",
      {
        class: "status-stepper-nav",
        "aria-label": "Delivery progress",
      },
      [
        createElement(
          "ol",
          { class: "status-stepper" },
          steps.map((step, idx) => {
            const isCompleted = idx <= currentStepIndex && currentStatus !== "CANCELLED";
            const isCurrent = idx === currentStepIndex && currentStatus !== "CANCELLED";
            const stepClass = `stepper-step ${isCompleted ? "completed" : "pending"}`;

            const stepAttrs: Record<string, unknown> = { class: stepClass };
            if (isCurrent) {
              stepAttrs["aria-current"] = "step";
            }

            return createElement("li", stepAttrs, [
              createElement("span", { class: "step-label" }, [step.replace("_", " ")]),
            ]);
          })
        ),
      ]
    );

    // --- 5. MAP & LIVE GPS OVERVIEW ---
    const etaValue = tracking.estimated_arrival || tracking.eta;
    const etaDate = etaValue ? new Date(etaValue) : null;
    const validEtaDate = etaDate && Number.isFinite(etaDate.getTime()) ? etaDate : null;
    const mapLat = Number(tracking.current_location?.lat);
    const mapLng = Number(tracking.current_location?.lng);
    const hasMapCoordinates =
      Number.isFinite(mapLat) && Number.isFinite(mapLng) && !(mapLat === 0 && mapLng === 0);
    const mapContainer = createElement(
      "section",
      {
        class: "delivery-live-map",
        "aria-label": "Live GPS tracking and map",
      },
      [
        createElement(
          "div",
          { class: "map-content" },
          [
            createElement("p", { class: "map-status-text" }, [
              currentStatus === "IN_TRANSIT"
                ? "🛰️ Live GPS Tracking Active (Courier en route)"
                : "📍 Route Overview Map",
            ]),
            hasMapCoordinates
              ? createSandboxedMapIframe(
                  `https://www.openstreetmap.org/export/embed.html?bbox=${mapLng - 0.05}%2C${mapLat - 0.05}%2C${mapLng + 0.05}%2C${mapLat + 0.05}&layer=mapnik&marker=${mapLat}%2C${mapLng}`,
                  "Live delivery map",
                  360
                )
              : createElement("p", { class: "map-subtitle" }, ["Live map coordinates unavailable"]),
            validEtaDate
              ? createElement("p", { class: "map-subtitle" }, [
                  "ETA: ",
                  createElement("time", { datetime: validEtaDate.toISOString() }, [
                    Datex(etaValue, true),
                  ]),
                ])
              : "",
          ].filter(Boolean)
        ),
      ]
    );

    // --- 6. ROLE ACTIONS ---
    const actionsContainer = createElement("footer", { class: "delivery-card-actions" });

    const isAssignedCourier =
      assignedIdentity !== "" &&
      (assignedIdentity === driverIdentity || assignedIdentity === currentUser);

    if (userRole === "courier" && (currentStatus === "CREATED" || isAssignedCourier)) {
      if (currentStatus === "CREATED") {
        const claimBtn = Button({
          title: `Claim Delivery`,
          id: "btn-claim",
          events: {
            click: async () => {
              try {
                await claimDelivery(id);
                Notify("Delivery claimed! Heading to pickup.", { type: "success" });
                displayDelivery(container, deliveryId, options);
              } catch (err: unknown) {
                Notify(err instanceof Error ? err.message : "Failed to claim delivery.", {
                  type: "error",
                });
              }
            },
          },
          classes: "btn-primary",
        });
        claimBtn.setAttribute("aria-label", `Claim delivery #${id}`);
        actionsContainer.append(claimBtn);
      } else if (currentStatus === "ASSIGNED") {
        const acceptBtn = Button({
          title: "Accept Delivery",
          id: "btn-accept",
          events: { click: async () => handleStatusUpdate(id, "ACCEPTED", container, options) },
          classes: "buttonx primary",
        });
        acceptBtn.setAttribute("aria-label", `Accept delivery #${id}`);
        actionsContainer.append(acceptBtn);
      } else if (currentStatus === "ACCEPTED") {
        const pickupBtn = Button({
          title: "Mark Package Picked Up",
          id: "btn-pickup",
          events: {
            click: async () => handleStatusUpdate(id, "PICKED_UP", container, options),
          },
          classes: "buttonx primary",
        });
        pickupBtn.setAttribute("aria-label", `Mark package for delivery #${id} as picked up`);
        actionsContainer.append(pickupBtn);
      } else if (currentStatus === "PICKED_UP") {
        const transitBtn = Button({
          title: "Start Transit to Dropoff",
          id: "btn-transit",
          events: {
            click: async () => handleStatusUpdate(id, "IN_TRANSIT", container, options),
          },
          classes: "buttonx primary",
        });
        transitBtn.setAttribute("aria-label", `Start transit for delivery #${id}`);
        actionsContainer.append(transitBtn);
      } else if (currentStatus === "IN_TRANSIT") {
        const completeBtn = Button({
          title: "Complete Delivery (Verify OTP)",
          id: "btn-complete",
          events: {
            click: async () => {
              const otp = await requestDeliveryOTP(
                "Complete Delivery",
                "Enter the 6-digit handover OTP from the recipient"
              );
              if (otp) {
                await handleStatusUpdate(id, "DELIVERED", container, options, { otp });
              }
            },
          },
          classes: "buttonx primary",
        });
        completeBtn.setAttribute("aria-label", `Complete delivery #${id} with handover OTP`);
        actionsContainer.append(completeBtn);
      }
    }

    const isCreator = Boolean(item.userid && currentUser && String(item.userid) === currentUser);
    const isReceiver = Boolean(item.receiver_id && currentUser && String(item.receiver_id) === currentUser);

    if ((isCreator || isReceiver) && currentStatus === "CREATED") {
      const cancelBtn = Button({
        title: "Cancel Delivery Order",
        id: "btn-cancel-delivery",
        events: {
          click: async () => {
            if (await confirmDeliveryAction("Cancel this delivery request?")) {
              try {
                await cancelDelivery(id);
                Notify("Delivery cancelled successfully", { type: "success" });
                navigate("/deliveries");
              } catch (err: unknown) {
                Notify(err instanceof Error ? err.message : "Failed to cancel delivery", {
                  type: "error",
                });
              }
            }
          },
        },
        classes: "btn-danger",
      });
      cancelBtn.setAttribute("aria-label", `Cancel delivery order #${id}`);
      actionsContainer.append(cancelBtn);
    }

    // --- 7. ACTIVITY LOGS ---
    const safeDetailLogTime = (log: DeliveryEvent) => {
      const time = new Date(log.created_at || log.timestamp || 0).getTime();
      return Number.isFinite(time) ? time : 0;
    };

    const combinedLogs = [...history, ...events].sort(
      (a, b) => safeDetailLogTime(b) - safeDetailLogTime(a)
    );

    const historyList = createElement(
      "ol",
      { class: "tracking-history-list" },
      combinedLogs.length === 0
        ? [createElement("li", { class: "empty-history" }, ["No status updates recorded yet."])]
        : combinedLogs.map((log) => {
            const rawTimestamp = log.created_at || log.timestamp || Date.now();
            const logDate = new Date(rawTimestamp);
            const hasValidLogDate = Number.isFinite(logDate.getTime());

            return createElement(
              "li",
              { class: "history-item" },
              [
                createElement("div", { class: "history-timestamp" }, [
                  hasValidLogDate
                    ? createElement("time", { datetime: logDate.toISOString() }, [
                        Datex(rawTimestamp, true),
                      ])
                    : "Date unavailable",
                ]),
                createElement("div", { class: "history-event" }, [
                  log.status || log.event_type || "Event logged",
                ]),
                log.description
                  ? createElement("div", { class: "history-desc" }, [log.description])
                  : "",
              ].filter(Boolean)
            );
          })
    );

    // --- 8. PROOF OF DELIVERY ---
    let proofSection: HTMLElement | null = null;
    if (proof?.url) {
      const proofDate = proof.timestamp ? new Date(proof.timestamp) : null;
      const hasValidProofDate = proofDate && Number.isFinite(proofDate.getTime());

      proofSection = createElement(
        "section",
        {
          class: "delivery-info-group proof-section",
          "aria-labelledby": `proof-heading-${id}`,
        },
        [
          createElement("h3", { id: `proof-heading-${id}` }, ["Proof of Delivery"]),
          createElement("figure", { class: "proof-content" }, [
            createElement(
              "button",
              {
                type: "button",
                class: "proof-image-btn",
                "aria-label": "Open proof of delivery photo in new tab",
                events: { click: () => window.open(proof.url, "_blank", "noopener,noreferrer") },
              },
              [
                createElement("img", {
                  src: proof.url,
                  alt: `Proof of Delivery photograph for order #${id}`,
                  class: "proof-image",
                }),
              ]
            ),
          ]),
        ]
      );
    }

    // --- 9. DETAILS CARD RENDER ---
    const createdAtDate = item.created_at ? new Date(item.created_at) : null;
    const hasValidCreatedAt = createdAtDate && Number.isFinite(createdAtDate.getTime());

    const payout =
      item.payout !== undefined && item.payout !== null && item.payout !== ""
        ? `$${Number(item.payout).toFixed(2)}`
        : "Payout N/A";

    const card = createElement(
      "article",
      {
        class: "delivery-details-card",
        "aria-labelledby": `delivery-title-${id}`,
      },
      [
        createElement("header", { class: "delivery-card-header" }, [
          createElement("h2", { id: `delivery-title-${id}` }, [`Delivery #${id}`]),
          createElement("span", { class: statusClass }, [currentStatus]),
        ]),

        stepperNode,
        mapContainer,

        createElement(
          "div",
          { class: "delivery-card-body" },
          [
            createElement(
              "section",
              { class: "delivery-info-group", "aria-labelledby": `pickup-heading-${id}` },
              [
                createElement("h3", { id: `pickup-heading-${id}` }, ["Pickup Details"]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Address: "]),
                  createElement("address", { class: "address-inline" }, [
                    item.pickup_loc?.address || "N/A",
                  ]),
                ]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Contact Person: "]),
                  item.pickup_contact || "On site",
                ]),
              ]
            ),

            createElement(
              "section",
              { class: "delivery-info-group", "aria-labelledby": `dropoff-heading-${id}` },
              [
                createElement("h3", { id: `dropoff-heading-${id}` }, ["Dropoff Details"]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Address: "]),
                  createElement("address", { class: "address-inline" }, [
                    item.dropoff_loc?.address || "N/A",
                  ]),
                ]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Contact Person: "]),
                  item.dropoff_contact || "Recipient",
                ]),
              ]
            ),

            createElement(
              "section",
              { class: "delivery-info-group", "aria-labelledby": `financials-heading-${id}` },
              [
                createElement("h3", { id: `financials-heading-${id}` }, ["Logistics & Financials"]),
                createElement("p", {}, [createElement("strong", {}, ["Payout: "]), payout]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Vehicle Req: "]),
                  item.vehicle_type || "Vehicle N/A",
                ]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Created At: "]),
                  createElement("time", { datetime: createdAtDate?.toISOString() }, [
                    Datex(item.created_at, true),
                  ]),
                ]),
              ]
            ),

            createElement(
              "section",
              { class: "delivery-info-group", "aria-labelledby": `security-heading-${id}` },
              [
                createElement("h3", { id: `security-heading-${id}` }, ["Handover Security"]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Delivery OTP Code: "]),
                  item.handover_otp || "****",
                ]),
                createElement("p", {}, [
                  createElement("strong", {}, ["Assigned Courier: "]),
                  item.courier_name || (item.courier_id ? `#${item.courier_id}` : "Unassigned"),
                ]),
              ]
            ),

            proofSection,

            createElement(
              "section",
              {
                class: "delivery-info-group activity-history-group",
                "aria-labelledby": `activity-heading-${id}`,
              },
              [
                createElement("h3", { id: `activity-heading-${id}` }, [
                  "Activity & Tracking History",
                ]),
                historyList,
              ]
            ),
          ].filter(Boolean)
        ),

        actionsContainer,
      ]
    );

    pageWrapper.appendChild(card);
  } catch (err: unknown) {
    pageWrapper.replaceChildren(
      createElement("div", { class: "deliveries-error", role: "alert" }, [
        err instanceof Error ? err.message : "Failed to load delivery details.",
      ])
    );
  }
}

async function handleStatusUpdate(
  deliveryId: string | number,
  newStatus: string,
  container: HTMLElement | null,
  options: DisplayDeliveryOptions,
  extraPayload: Record<string, unknown> = {}
): Promise<void> {
  try {
    const actionByStatus: Record<string, string> = {
      ACCEPTED: "accept",
      PICKED_UP: "pickup",
      IN_TRANSIT: "start",
      DELIVERED: "complete",
    };
    const action = actionByStatus[newStatus];
    if (!action) throw new Error(`Unsupported lifecycle status: ${newStatus}`);
    await updateDeliveryLifecycle(deliveryId, action, extraPayload);
    Notify(`Delivery status updated to ${newStatus}`, { type: "success" });
    displayDelivery(container, deliveryId, options);
  } catch (err: unknown) {
    Notify(err instanceof Error ? err.message : `Failed to update status to ${newStatus}`, {
      type: "error",
    });
  }
}

export default displayDelivery;
