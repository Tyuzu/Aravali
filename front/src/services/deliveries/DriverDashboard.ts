import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import Datex from "../../components/base/Datex.js";
import Notify from "../../components/ui/Notify.js";
import { createMainLayout } from "../../components/layout/mainLayout.js";
import { createAsideContent } from "../../components/layout/asideLayout.js";
import { adspace } from "../ads/newsda.js";
import { navigate } from "../../routes/navigate.js";
import {
  fetchDriverStatus,
  setDriverOnline,
  setDriverOffline,
  sendGPSLocation,
  fetchActiveDeliveries,
  updateDeliveryLifecycle,
  fetchDriverMetrics,
  fetchDriverProfile,
  updateDriverProfile,
} from "../../services/deliveries/deliveriesApi.js";
import { requestDeliveryOTP } from "./deliveryDialogs.js";

// Interface definitions for API payloads and objects
interface GpsPayload {
  lat: number;
  lng: number;
  heading: number;
  speed: number;
}

interface DeliveryLocation {
  address?: string;
}

interface DeliveryJob {
  deliveryid?: string | number;
  id?: string | number;
  pickup_loc?: DeliveryLocation;
  dropoff_loc?: DeliveryLocation;
  status?: string;
}

interface ActiveDeliveriesResponse {
  deliveries?: DeliveryJob[];
  [key: string]: unknown;
}

interface DriverStatusResponse {
  is_online?: boolean;
  status?: string;
  [key: string]: unknown;
}

// Keep active tracker references at module scope or attach cleanup to container
let activeWatchId: number | null = null;
let lastGpsSentAt = 0;
let lastGpsLat: number | null = null;
let lastGpsLng: number | null = null;

export function stopGpsTracker(): void {
  if (activeWatchId !== null) {
    navigator.geolocation.clearWatch(activeWatchId);
    activeWatchId = null;
  }
}

export async function DriverDashboard(
  container: HTMLElement | null,
  isLoggedIn: boolean
): Promise<void> {
  const contentContainer =
    container && typeof container === "object" && container.nodeType ? container : null;

  if (!contentContainer) {
    console.error("DriverDashboard: Missing DOM container element.");
    return;
  }

  // Ensure any previous geolocation tracking loop is cleaned up before re-rendering
  stopGpsTracker();

  contentContainer.replaceChildren();
  const PAGE_NAME = "driver-dashboard";

  // --- ASIDE / SIDEBAR ACTIONS ---
  const asideChildren = [
    Button({
      title: "Available Jobs Feed",
      id: "btn-jobs-feed",
      events: { click: () => navigate("/deliveries/available") },
      classes: "buttonx primary",
    }),
    Button({
      title: "Earnings History",
      id: "btn-earnings",
      events: { click: () => navigate("/driver/earnings") },
      classes: "buttonx secondary",
    }),
    Button({
      title: "SOS / Support",
      id: "btn-support",
      events: { click: () => alert("Connecting to Dispatcher...") },
      classes: "buttonx danger",
    }),
    adspace("aside", PAGE_NAME, {
      layout: "vertical",
      width: 300,
      height: 250,
      refreshInterval: 30000,
    }),
  ];

  const asideContent = createAsideContent({
    title: "Driver Controls",
    children: asideChildren,
    showAd: false,
  });

  // --- MAIN LAYOUT HEADER ---
  const mainHeader = [
    createElement("header", { class: "driver-dashboard-header" }, [
      createElement("h1", {}, ["Courier Console & Tracking"]),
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
    pageClass: "driver-dashboard-page",
  });

  contentContainer.append(layout);
  const mainElement = layout.querySelector("main") || layout.querySelector(".layout-main");

  if (!mainElement) {
    console.error("DriverDashboard: Main element layout target not found.");
    return;
  }

  // State Indicators
  const statusIndicator = createElement(
    "span",
    {
      class: "driver-status-badge offline",
      id: "duty-status-badge",
    },
    ["OFFLINE"]
  );

  const locationReadout = createElement(
    "div",
    {
      class: "gps-readout",
      role: "status",
      "aria-live": "polite",
    },
    ["GPS Idle"]
  );

  // Start High-Accuracy Position Tracking
  const startGpsTracker = (): void => {
    if (!navigator.geolocation) {
      locationReadout.textContent = "Geolocation is not supported by your browser.";
      return;
    }

    if (activeWatchId !== null) {
      return;
    }

    activeWatchId = navigator.geolocation.watchPosition(
      async (position) => {
        const now = Date.now();
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const movedAtLeast25m =
          lastGpsLat === null ||
          lastGpsLng === null ||
          6371000 *
            2 *
            Math.asin(
              Math.sqrt(
                Math.sin(((lat - lastGpsLat) * Math.PI) / 180 / 2) ** 2 +
                  Math.cos((lastGpsLat * Math.PI) / 180) *
                    Math.cos((lat * Math.PI) / 180) *
                    Math.sin(((lng - lastGpsLng) * Math.PI) / 180 / 2) ** 2
              )
            ) >=
            25;
        if (now - lastGpsSentAt < 10000 || !movedAtLeast25m) return;
        lastGpsSentAt = now;
        lastGpsLat = lat;
        lastGpsLng = lng;

        const payload: GpsPayload = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          heading: position.coords.heading || 0,
          speed: position.coords.speed || 0,
        };

        try {
          // Throttle GPS updates to prevent flooding
          const speedKmH = Math.round((payload.speed || 0) * 3.6);
          locationReadout.textContent = `📍 Live GPS: ${payload.lat.toFixed(4)}, ${payload.lng.toFixed(4)} (${speedKmH} km/h)`;
        } catch (err: unknown) {
          locationReadout.textContent = `⚠️ GPS Sync Failed: ${err instanceof Error ? err.message : "Network Error"}`;
        }
      },
      (err) => {
        locationReadout.textContent = `❌ GPS Error: ${err.message}`;
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  };

  // Toggle Driver Online / Offline Status Button
  const toggleStatusBtn = Button({
    title: "Go Online",
    id: "btn-toggle-online",
    events: {
      click: async () => {
        const isCurrentlyOnline = statusIndicator.classList.contains("online");
        (toggleStatusBtn as HTMLButtonElement).disabled = true;

        try {
          if (isCurrentlyOnline) {
            await setDriverOffline();
            statusIndicator.textContent = "OFFLINE";
            statusIndicator.className = "driver-status-badge offline";
            toggleStatusBtn.textContent = "Go Online";
            toggleStatusBtn.setAttribute("aria-label", "Switch duty status to online");
            stopGpsTracker();
            locationReadout.textContent = "GPS Tracking Stopped";
            Notify("Driver status set to Offline", { type: "info" });
          } else {
            await setDriverOnline();
            statusIndicator.textContent = "ONLINE";
            statusIndicator.className = "driver-status-badge online";
            toggleStatusBtn.textContent = "Go Offline";
            toggleStatusBtn.setAttribute("aria-label", "Switch duty status to offline");
            startGpsTracker();
            Notify("Driver status set to Online", { type: "success" });
          }
        } catch (err: unknown) {
          Notify(err instanceof Error ? err.message : "Failed to update driver status", {
            type: "error",
          });
        } finally {
          (toggleStatusBtn as HTMLButtonElement).disabled = false;
        }
      },
    },
    classes: "btn-primary",
  });

  toggleStatusBtn.setAttribute("aria-label", "Switch duty status to online");

  // Shift Performance Metrics
  const metricsBar = createElement(
    "section",
    {
      class: "driver-metrics-bar",
      "aria-label": "Shift Performance Metrics",
    },
    [
      createMetricCard("Today's Earnings", "Loading..."),
      createMetricCard("Completed", "Loading..."),
      createMetricCard("Rating", "N/A"),
    ]
  );

  const activeJobsContainer = createElement(
    "div",
    {
      class: "active-jobs-list",
      role: "feed",
      "aria-live": "polite",
      "aria-label": "Assigned active deliveries feed",
    },
    [createElement("div", { class: "loading", role: "status" }, ["Loading active assignments..."])]
  );

  const dashboardWrapper = createElement("div", { class: "driver-dashboard" }, [
    metricsBar,
    createElement(
      "section",
      {
        class: "driver-control-card",
        "aria-labelledby": "status-card-title",
      },
      [
        createElement("h2", { id: "status-card-title", class: "card-title" }, [
          "Location & Duty Status",
        ]),
        createElement(
          "div",
          { class: "status-row", "aria-live": "polite", "aria-atomic": "true" },
          [createElement("strong", { id: "duty-label" }, ["Duty Status: "]), statusIndicator]
        ),
        createElement("div", { class: "action-row" }, [toggleStatusBtn]),
        locationReadout,
      ]
    ),
    createElement(
      "section",
      {
        class: "active-jobs-card",
        "aria-labelledby": "active-jobs-title",
      },
      [
        createElement("h2", { id: "active-jobs-title", class: "card-title" }, [
          "Active Deliveries",
        ]),
        activeJobsContainer,
      ]
    ),
  ]);

  mainElement.append(dashboardWrapper);

  // Load Active Deliveries Component
  const loadDeliveries = async (): Promise<void> => {
    try {
      const activeRes: unknown = await fetchActiveDeliveries();
      const activeResponse =
        typeof activeRes === "object" && activeRes !== null
          ? (activeRes as ActiveDeliveriesResponse)
          : {};
      const activeDeliveries: DeliveryJob[] = Array.isArray(activeRes)
        ? (activeRes as DeliveryJob[])
        : Array.isArray(activeResponse.deliveries)
          ? activeResponse.deliveries
          : [];

      activeJobsContainer.replaceChildren();

      if (activeDeliveries.length === 0) {
        activeJobsContainer.append(
          createElement("p", { class: "empty-jobs", role: "status" }, [
            "No active delivery tasks assigned. Go online or check the Available Jobs feed!",
          ])
        );
        return;
      }

      activeDeliveries.forEach((job) => {
        const jobId = job.deliveryid ?? job.id;
        const pickupAddr = job.pickup_loc?.address || "N/A";
        const dropoffAddr = job.dropoff_loc?.address || "N/A";
        const jobStatus = job.status || "IN_PROGRESS";

        const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dropoffAddr)}`;

        const navBtn = Button({
          title: "Navigate Map",
          id: `btn-nav-${jobId}`,
          events: { click: () => window.open(navUrl, "_blank") },
          classes: "buttonx secondary",
        });
        navBtn.setAttribute("aria-label", `Navigate to dropoff address for Job ${jobId}`);

        const actionBtn = (() => {
          if (jobStatus === "ASSIGNED") {
            return Button({
              title: "Accept Delivery",
              id: `btn-accept-${jobId}`,
              classes: "buttonx primary",
              events: {
                click: async () => {
                  await updateDeliveryLifecycle(jobId as string | number, "accept");
                  await loadDeliveries();
                },
              },
            });
          }
          if (jobStatus === "ACCEPTED") {
            return Button({
              title: "Mark Picked Up",
              id: `btn-pickup-${jobId}`,
              classes: "buttonx primary",
              events: {
                click: async () => {
                  await updateDeliveryLifecycle(jobId as string | number, "pickup");
                  await loadDeliveries();
                },
              },
            });
          }
          if (jobStatus === "PICKED_UP") {
            return Button({
              title: "Start Transit",
              id: `btn-transit-${jobId}`,
              classes: "buttonx primary",
              events: {
                click: async () => {
                  await updateDeliveryLifecycle(jobId as string | number, "start");
                  await loadDeliveries();
                },
              },
            });
          }
          if (jobStatus === "IN_TRANSIT") {
            return Button({
              title: "Complete Handover",
              id: `btn-complete-${jobId}`,
              classes: "buttonx primary",
              events: {
                click: async () => {
                  const otp = await requestDeliveryOTP(
                    "Complete Handover",
                    "Enter the 6-digit handover verification OTP"
                  );

                  if (!otp) return;

                  try {
                    (actionBtn as HTMLButtonElement).disabled = true;
                    await updateDeliveryLifecycle(jobId as string | number, "complete", { otp });
                    Notify("Delivery completed successfully!", { type: "success" });
                    await loadDeliveries();
                  } catch (err: unknown) {
                    Notify(err instanceof Error ? err.message : "Verification failed.", {
                      type: "error",
                    });
                    (actionBtn as HTMLButtonElement).disabled = false;
                  }
                },
              },
            });
          }
          return null;
        })();

        const card = createElement(
          "article",
          {
            class: "job-item-card",
            "aria-labelledby": `job-heading-${jobId}`,
          },
          [
            createElement("header", { class: "job-header-row" }, [
              createElement("h3", { id: `job-heading-${jobId}`, class: "job-title" }, [
                `Job #${jobId}`,
              ]),
              createElement(
                "span",
                { class: `job-status-text status-${jobStatus.toLowerCase()}` },
                [jobStatus]
              ),
            ]),
            createElement("dl", { class: "job-details-list" }, [
              createElement("div", { class: "job-detail-item" }, [
                createElement("dt", {}, ["Pickup:"]),
                createElement("dd", {}, [
                  createElement("address", { class: "address-inline" }, [pickupAddr]),
                ]),
              ]),
              createElement("div", { class: "job-detail-item" }, [
                createElement("dt", {}, ["Dropoff:"]),
                createElement("dd", {}, [
                  createElement("address", { class: "address-inline" }, [dropoffAddr]),
                ]),
              ]),
            ]),
            createElement(
              "footer",
              { class: "job-actions-row" },
              actionBtn ? [navBtn, actionBtn] : [navBtn]
            ),
          ]
        );

        activeJobsContainer.append(card);
      });
    } catch (err) {
      activeJobsContainer.replaceChildren(
        createElement("p", { class: "error-text", role: "alert" }, [
          "Could not load active driver details.",
        ])
      );
    }
  };

  // Initial Hydration
  try {
    const metrics = await fetchDriverMetrics();
    metricsBar.replaceChildren(
      createMetricCard("Today's Earnings", formatDriverCurrency(metrics.earnings || 0)),
      createMetricCard("Completed", `${Number(metrics.completed || 0)} Jobs`),
      createMetricCard(
        "Rating",
        metrics.rating == null ? "N/A" : `${Number(metrics.rating).toFixed(2)} ★`
      )
    );

    const statusRes = await fetchDriverStatus<DriverStatusResponse>();
    if (statusRes?.is_online || statusRes?.status === "online") {
      statusIndicator.textContent = "ONLINE";
      statusIndicator.className = "driver-status-badge online";
      toggleStatusBtn.textContent = "Go Offline";
      toggleStatusBtn.setAttribute("aria-label", "Switch duty status to offline");
      startGpsTracker();
    }
    await loadDeliveries();
  } catch (err) {
    console.error("Dashboard hydration error:", err);
  }

  const cleanupObserver = new MutationObserver(() => {
    if (!document.contains(contentContainer) || contentContainer.childElementCount === 0) {
      stopGpsTracker();
      cleanupObserver.disconnect();
    }
  });
  cleanupObserver.observe(document.body, { childList: true, subtree: true });
}

function createMetricCard(label: string, value: string): HTMLElement {
  return createElement("div", { class: "metric-card" }, [
    createElement("dl", {}, [
      createElement("dt", { class: "metric-label" }, [label]),
      createElement("dd", { class: "metric-value" }, [value]),
    ]),
  ]);
}

function formatDriverCurrency(value: unknown): string {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export async function DriverRegistration(container: HTMLElement | null): Promise<void> {
  if (!container) return;
  container.replaceChildren();

  const existingProfile = await fetchDriverProfile().catch(() => null);
  const name = String(existingProfile?.name || "");
  const phone = String(existingProfile?.phone || "");
  const vehicleType = String(existingProfile?.vehicle_type || "bike");
  const isUpdate = Boolean(name || phone);

  const form = createElement("form", {
    class: "driver-registration-form",
    autocomplete: "on",
  }) as HTMLFormElement;

  const nameInput = createElement("input", {
    id: "driver-name",
    name: "name",
    type: "text",
    value: name,
    placeholder: "e.g. Aaron Smith",
    required: "true",
    autocomplete: "name",
  }) as HTMLInputElement;

  const phoneInput = createElement("input", {
    id: "driver-phone",
    name: "phone",
    type: "tel",
    value: phone,
    placeholder: "+91 98765 43210",
    required: "true",
    autocomplete: "tel",
    inputmode: "tel",
    minlength: 7,
    maxlength: 20,
  }) as HTMLInputElement;

  const vehicleSelect = createElement("select", {
    id: "driver-vehicle",
    name: "vehicle_type",
  }, [
    createElement("option", { value: "bike", selected: vehicleType === "bike" ? "true" : undefined }, ["Bike"]),
    createElement("option", { value: "car", selected: vehicleType === "car" ? "true" : undefined }, ["Car"]),
    createElement("option", { value: "van", selected: vehicleType === "van" ? "true" : undefined }, ["Van"]),
  ]) as HTMLSelectElement;

  const submit = Button({
    title: isUpdate ? "Update Courier Profile" : "Save Courier Profile",
    id: "btn-save-driver-profile",
    classes: "buttonx primary",
    type: "submit",
  }) as HTMLButtonElement;

  const backButton = Button({
    title: "Back",
    classes: "buttonx secondary",
    type: "button",
  }) as HTMLButtonElement;
  backButton.addEventListener("click", () => navigate("/dash/driver"));

  const header = createElement("div", { class: "driver-registration-header" }, [
    createElement("div", { class: "driver-registration-heading" }, [
      createElement("span", { class: "driver-registration-eyebrow" }, ["Courier account"]),
      createElement("h1", {}, [isUpdate ? "Update courier profile" : "Become a courier"]),
      createElement("p", {}, ["Add your contact and vehicle details to start receiving delivery assignments."]),
    ]),
  ]);

  const nameField = createElement("div", { class: "driver-form-field" }, [
    createElement("label", { for: "driver-name" }, ["Full name"]),
    nameInput,
  ]);

  const phoneField = createElement("div", { class: "driver-form-field" }, [
    createElement("label", { for: "driver-phone" }, ["Phone number"]),
    phoneInput,
    createElement("span", { class: "driver-field-hint" }, ["We’ll use this for delivery updates."]),
  ]);

  const vehicleField = createElement("div", { class: "driver-form-field" }, [
    createElement("label", { for: "driver-vehicle" }, ["Vehicle type"]),
    vehicleSelect,
  ]);

  form.append(
    header,
    createElement("div", { class: "driver-registration-fields" }, [
      nameField,
      phoneField,
      vehicleField,
    ]),
    createElement("div", { class: "driver-registration-actions" }, [backButton, submit])
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    submit.disabled = true;
    submit.textContent = "Saving…";
    try {
      await updateDriverProfile({
        name: nameInput.value.trim(),
        phone: phoneInput.value.trim(),
        vehicle_type: vehicleSelect.value,
      });
      Notify("Courier profile saved successfully!", { type: "success" });
      navigate("/dash/driver");
    } catch (err) {
      Notify(err instanceof Error ? err.message : "Failed to save courier profile", {
        type: "error",
      });
      submit.disabled = false;
      submit.textContent = isUpdate ? "Update Courier Profile" : "Save Courier Profile";
    }
  });

  container.append(createElement("main", { class: "driver-registration-page" }, [form]));
}

export async function DriverEarnings(container: HTMLElement | null): Promise<void> {
  if (!container) return;
  container.replaceChildren();
  const main = createElement("main", { class: "driver-earnings-page" }, [
    createElement("h1", {}, ["Courier Earnings"]),
  ]);
  container.append(main);
  try {
    const metrics = await fetchDriverMetrics();
    main.append(
      createMetricCard("Today's Earnings", formatDriverCurrency(metrics.earnings || 0)),
      createMetricCard("Completed Deliveries", `${Number(metrics.completed || 0)} Jobs`),
      createMetricCard(
        "Rating",
        metrics.rating == null ? "N/A" : `${Number(metrics.rating).toFixed(2)} ★`
      )
    );
  } catch (err) {
    main.append(
      createElement("p", { class: "error-text", role: "alert" }, [
        err instanceof Error ? err.message : "Could not load earnings",
      ])
    );
  }
}

export default DriverDashboard;
