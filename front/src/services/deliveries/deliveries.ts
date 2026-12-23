import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import Datex from "../../components/base/Datex.js";
import Notify from "../../components/ui/Notify.js";
import { navigate } from "../../routes/navigate.js";
import { createMainLayout } from "../../components/layout/mainLayout.js";
import { createAsideContent } from "../../components/layout/asideLayout.js";
import { adspace } from "../ads/newsda.js";
import {
  fetchAllDeliveries,
  fetchAvailableJobs,
  fetchActiveDeliveries,
  claimDelivery,
  cancelDelivery,
  fetchDriverProfile,
} from "../../services/deliveries/deliveriesApi.js";
import { confirmDeliveryAction } from "./deliveryDialogs.js";
import { createSandboxedMapIframe } from "../../utils/secureFrame.js";

// --- INTERFACES & TYPES ---
interface DeliveryLocation {
  address?: string;
  lat?: number;
  lng?: number;
  [key: string]: unknown;
}

interface DeliveryItem {
  deliveryid?: string | number;
  id?: string | number;
  status?: string;
  payout?: number | string;
  distance_km?: number;
  pickup_loc?: DeliveryLocation;
  dropoff_loc?: DeliveryLocation;
  package_weight?: number | string;
  vehicle_type?: string;
  is_fragile?: boolean;
  expires_at?: string | number;
  created_at?: string | number;
  userid?: string;
  receiver_id?: string;
}

interface DisplayDeliveriesOptions {
  userRole?: string;
  [key: string]: unknown;
}

export async function displayDeliveries(
  isLoggedIn: boolean | HTMLElement | null,
  container?: HTMLElement | null,
  options: DisplayDeliveriesOptions = {}
): Promise<void> {
  stopDeliveryCountdowns();
  const contentContainer =
    container && typeof container === "object" && container.nodeType
      ? container
      : isLoggedIn && typeof isLoggedIn === "object" && (isLoggedIn as HTMLElement).nodeType
        ? (isLoggedIn as HTMLElement)
        : null;

  if (typeof isLoggedIn === "boolean" && !isLoggedIn && !container) {
    return;
  }

  if (!contentContainer) {
    console.error("displayDeliveries: Missing DOM container element.");
    return;
  }

  contentContainer.replaceChildren();
  const PAGE_NAME = "deliveries";

  // --- STATE ---
  let rawDeliveries: DeliveryItem[] = [];
  let filteredDeliveries: DeliveryItem[] = [];
  let currentViewMode: "grid" | "list" | "map" = savedViewMode;
  let userRole =
    options.userRole ||
    (window.location.pathname === "/deliveries/available" ? "courier" : "sender");
  let currentPage = savedPage;
  const PAGE_SIZE = 6;
  let searchQuery = savedSearchQuery;
  let statusFilter = savedStatusFilter;
  let sortBy = savedSortBy;

  // --- SIDEBAR ACTIONS ---
  const actionButtons: HTMLElement[] = [];
  if (typeof isLoggedIn === "boolean" && isLoggedIn) {
    actionButtons.push(
      Button({
        title: "Create Delivery",
        id: "btn-crt-del",
        events: { click: () => navigate("/delivery/create") },
        classes: "buttonx primary",
      })
    );
    actionButtons.push(
      Button({
        title: "Register as Driver",
        id: "btn-reg-drv",
        events: { click: () => navigate("/delivery/addDriver") },
        classes: "buttonx primary",
      })
    );
  }

  const actionsWrapper = createElement("div", { class: "aside-actions-group" }, actionButtons);

  // Sidebar Ad Placement
  const sidebarAd = adspace("aside", PAGE_NAME, {
    layout: "vertical",
    width: 300,
    height: 250,
    refreshInterval: 30000,
  });

  const asideContent = createAsideContent({
    title: "Operations",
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

  // --- TOP HEADER & CONTROLS ---
  const refreshBtn = createElement(
    "button",
    {
      type: "button",
      class: "btn-refresh",
      "aria-label": "Refresh deliveries list",
      events: {
        click: async () => {
          refreshBtn.disabled = true;
          refreshBtn.textContent = "Refreshing...";
          refreshBtn.setAttribute("aria-busy", "true");
          await loadDeliveries();
          refreshBtn.disabled = false;
          refreshBtn.textContent = "🔄 Refresh";
          refreshBtn.removeAttribute("aria-busy");
        },
      },
    },
    ["🔄 Refresh"]
  );

  const headerContainer = createElement("header", { class: "deliveries-header" }, [
    createElement("div", { class: "deliveries-header-row" }, [
      createElement("h1", {}, ["Deliveries & Shipments"]),
      refreshBtn,
    ]),
    adspace("inbody", PAGE_NAME, {
      layout: "horizontal",
      width: 728,
      height: 90,
      refreshInterval: 45000,
    }),
  ]);

  // --- FILTER, SORT & SEARCH BAR (FORM / TOOLBAR) ---
  const searchInput = createElement("input", {
    type: "search",
    id: "delivery-search",
    placeholder: "Search address, package or ID...",
    class: "delivery-search-input",
    "aria-label": "Search shipments",
    events: {
      input: (e: Event) => {
        searchQuery = (e.target as HTMLInputElement).value.toLowerCase();
        savedSearchQuery = searchQuery;
        applyFiltersAndRender();
      },
    },
  });

  const statusSelect = createElement(
    "select",
    {
      id: "delivery-status-filter",
      class: "delivery-filter-select",
      "aria-label": "Filter by status",
      events: {
        change: (e: Event) => {
          statusFilter = (e.target as HTMLSelectElement).value;
          savedStatusFilter = statusFilter;
          applyFiltersAndRender();
        },
      },
    },
    [
      createElement("option", { value: "ALL" }, ["All Statuses"]),
      createElement("option", { value: "CREATED" }, ["Available"]),
      createElement("option", { value: "ASSIGNED" }, ["Assigned"]),
      createElement("option", { value: "IN_TRANSIT" }, ["In Transit"]),
      createElement("option", { value: "DELIVERED" }, ["Delivered"]),
      createElement("option", { value: "CANCELLED" }, ["Cancelled"]),
    ]
  );

  const sortSelect = createElement(
    "select",
    {
      id: "delivery-sort",
      class: "delivery-sort-select",
      "aria-label": "Sort deliveries",
      events: {
        change: (e: Event) => {
          sortBy = (e.target as HTMLSelectElement).value;
          savedSortBy = sortBy;
          applyFiltersAndRender();
        },
      },
    },
    [
      createElement("option", { value: "newest" }, ["Newest First"]),
      createElement("option", { value: "payout" }, ["Highest Payout"]),
      createElement("option", { value: "expiry" }, ["Expiring Soon"]),
    ]
  );

  // Grid vs List vs Map View Selector
  const btnGridMode = createElement(
    "button",
    {
      type: "button",
      class: "btn-view-toggle active",
      "aria-pressed": "true",
      events: { click: (e: Event) => setViewMode("grid", e.currentTarget as HTMLElement) },
    },
    ["Grid"]
  );

  const btnListMode = createElement(
    "button",
    {
      type: "button",
      class: "btn-view-toggle",
      "aria-pressed": "false",
      events: { click: (e: Event) => setViewMode("list", e.currentTarget as HTMLElement) },
    },
    ["List"]
  );

  const btnMapMode = createElement(
    "button",
    {
      type: "button",
      class: "btn-view-toggle",
      "aria-pressed": "false",
      events: { click: (e: Event) => setViewMode("map", e.currentTarget as HTMLElement) },
    },
    ["Map"]
  );

  const viewToggleGroup = createElement(
    "div",
    {
      class: "view-toggle-group",
      role: "group",
      "aria-label": "View display mode toggle",
    },
    [btnGridMode, btnListMode, btnMapMode]
  );

  const toolbar = createElement(
    "form",
    {
      class: "deliveries-toolbar",
      role: "search",
      "aria-label": "Filter and search deliveries",
      events: {
        submit: (e: Event) => e.preventDefault(),
      },
    },
    [searchInput, statusSelect, sortSelect, viewToggleGroup]
  );

  const mainHeader = [headerContainer, toolbar];

  // --- LAYOUT SETUP ---
  const layout = createMainLayout({
    mainContent: mainHeader,
    asideContent,
    pageClass: "deliveries-page",
  });

  contentContainer.append(layout);
  const mainElement = layout.querySelector("main") || layout.querySelector(".layout-main");

  if (!mainElement) {
    console.error("displayDeliveries: Main layout container element missing.");
    return;
  }

  const listContainer = createElement("section", {
    class: "deliveries-list-container",
    "aria-live": "polite",
    "aria-label": "Shipments List",
  });

  mainElement.append(listContainer);

  // --- VIEW MODE TOGGLE HELPER ---
  function setViewMode(mode: "grid" | "list" | "map", btnElement: HTMLElement) {
    currentViewMode = mode;
    savedViewMode = mode;
    const buttons = viewToggleGroup.querySelectorAll(".btn-view-toggle");
    buttons.forEach((btn) => {
      btn.classList.remove("active");
      btn.setAttribute("aria-pressed", "false");
    });

    if (btnElement) {
      btnElement.classList.add("active");
      btnElement.setAttribute("aria-pressed", "true");
    }
    renderList();
  }

  // --- FETCH DELIVERIES ---
  async function loadDeliveries() {
    listContainer.replaceChildren(
      createElement("div", { class: "deliveries-loading", role: "status" }, [
        "Loading shipments...",
      ])
    );
    try {
      let deliveries: DeliveryItem[] = [];
      if (window.location.pathname === "/deliveries/available") {
        userRole = "courier";
      } else {
        try {
          await fetchDriverProfile();
          userRole = "courier";
        } catch {
          userRole = "sender";
        }
      }
      if (userRole === "courier") {
        const [availableRes, activeRes] = await Promise.allSettled([
          fetchAvailableJobs({ cache: "no-store" }),
          fetchActiveDeliveries({ cache: "no-store" }),
        ]);

        const toItems = (response: PromiseSettledResult<unknown>): DeliveryItem[] => {
          if (response.status !== "fulfilled") return [];
          if (Array.isArray(response.value)) return response.value as DeliveryItem[];
          if (typeof response.value === "object" && response.value !== null) {
            const body = response.value as { data?: DeliveryItem[]; deliveries?: DeliveryItem[] };
            return body.data || body.deliveries || [];
          }
          return [];
        };

        if (availableRes.status === "rejected") {
          Notify("Available jobs could not be loaded.", { type: "warning" });
        }
        if (activeRes.status === "rejected") {
          Notify("Active assignments could not be loaded.", { type: "warning" });
        }
        deliveries = [...toItems(availableRes), ...toItems(activeRes)].filter(
          (item, index, all) => {
            const id = item.deliveryid ?? item.id;
            return (
              all.findIndex((candidate) => (candidate.deliveryid ?? candidate.id) === id) === index
            );
          }
        );
      } else {
        const resp = await fetchAllDeliveries({}, { cache: "no-store" });
        deliveries = Array.isArray(resp) ? resp : [];
      }

      rawDeliveries = deliveries;
      applyFiltersAndRender();
    } catch (err: unknown) {
      listContainer.replaceChildren(
        createElement("div", { class: "deliveries-error", role: "alert" }, [
          err instanceof Error ? err.message : "Failed to load deliveries.",
        ])
      );
    }
  }

  // --- FILTERING & SORTING LOGIC ---
  function applyFiltersAndRender() {
    currentPage = 1;
    savedPage = 1;
    filteredDeliveries = rawDeliveries.filter((item) => {
      const matchesStatus =
        statusFilter === "ALL" || (item.status || "CREATED").toUpperCase() === statusFilter;
      const id = String(item.deliveryid ?? item.id ?? "").toLowerCase();
      const pickup = (item.pickup_loc?.address || "").toLowerCase();
      const dropoff = (item.dropoff_loc?.address || "").toLowerCase();

      const matchesSearch =
        !searchQuery ||
        id.includes(searchQuery) ||
        pickup.includes(searchQuery) ||
        dropoff.includes(searchQuery);
      return matchesStatus && matchesSearch;
    });

    // Sorting
    filteredDeliveries.sort((a, b) => {
      if (sortBy === "payout") {
        return Number(b.payout || 0) - Number(a.payout || 0);
      }
      if (sortBy === "expiry") {
        const safeTime = (value: unknown) => {
          const time = new Date(value as string | number).getTime();
          return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
        };
        return safeTime(a.expires_at) - safeTime(b.expires_at);
      }
      const safeCreatedTime = (value: unknown) => {
        const time = new Date(value as string | number).getTime();
        return Number.isFinite(time) ? time : 0;
      };
      return safeCreatedTime(b.created_at) - safeCreatedTime(a.created_at);
    });

    renderList();
  }

  // --- RENDER MAIN CONTENT ---
  function renderList() {
    listContainer.replaceChildren();

    if (!filteredDeliveries.length) {
      listContainer.append(
        createElement("div", { class: "deliveries-empty", role: "status" }, [
          "No matching deliveries found.",
        ])
      );
      return;
    }

    // Map View Handler
    if (currentViewMode === "map") {
      const mappable = filteredDeliveries.find((item) => {
        const lat = Number(item.pickup_loc?.lat);
        const lng = Number(item.pickup_loc?.lng);
        return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
      });
      const lat = Number(mappable?.pickup_loc?.lat);
      const lng = Number(mappable?.pickup_loc?.lng);
      const mapPlaceholder = createElement(
        "div",
        { class: "deliveries-map-view", role: "region", "aria-label": "Deliveries map view" },
        mappable
          ? [
              createSandboxedMapIframe(
                `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.05}%2C${lat - 0.05}%2C${lng + 0.05}%2C${lat + 0.05}&layer=mapnik&marker=${lat}%2C${lng}`,
                "Delivery locations map",
                420
              ),
            ]
          : [createElement("p", {}, ["Map unavailable: no valid delivery coordinates."])]
      );
      listContainer.append(mapPlaceholder);
      return;
    }

    // Pagination / Load More
    const paginatedItems = filteredDeliveries.slice(0, currentPage * PAGE_SIZE);
    const gridOrListClass = currentViewMode === "grid" ? "deliveries-grid" : "deliveries-list-view";

    const contentBox = createElement("div", {
      class: gridOrListClass,
      role: "feed",
      "aria-label": "Shipment listings",
    });

    paginatedItems.forEach((item, idx) => {
      contentBox.append(createDeliveryCard(item, userRole, renderList));

      // Inject in-list ad after every 5th item
      if ((idx + 1) % 5 === 0) {
        contentBox.append(
          adspace("inlist", PAGE_NAME, { layout: "horizontal", width: "100%", height: 120 })
        );
      }
    });

    listContainer.append(contentBox);

    // "Load More" controls
    if (paginatedItems.length < filteredDeliveries.length) {
      const remainingCount = filteredDeliveries.length - paginatedItems.length;
      const loadMoreBtn = Button({
        title: `Load More (${remainingCount} remaining)`,
        id: "btn-load-more",
        events: {
          click: () => {
            currentPage++;
            savedPage = currentPage;
            renderList();
          },
        },
        classes: "buttonx secondary btn-load-more",
      });
      loadMoreBtn.setAttribute("aria-label", `Load ${remainingCount} more deliveries`);

      const navContainer = createElement(
        "nav",
        { class: "pagination-container", "aria-label": "Pagination Navigation" },
        [loadMoreBtn]
      );
      listContainer.append(navContainer);
    }
  }

  // Execute Initial Load
  await loadDeliveries();

  (searchInput as HTMLInputElement).value = searchQuery;
  (statusSelect as HTMLSelectElement).value = statusFilter;
  (sortSelect as HTMLSelectElement).value = sortBy;
}

// ---------- CARD BUILDER ----------
function createDeliveryCard(
  item: DeliveryItem,
  userRole: string,
  onRenderList: () => void
): HTMLElement {
  const deliveryId = item.deliveryid ?? item.id ?? "N/A";
  const status = (item.status || "CREATED").toUpperCase();
  const payout =
    item.payout !== undefined && item.payout !== null && item.payout !== ""
      ? formatDeliveryCurrency(item.payout)
      : "Payout N/A";

  // Distance & Estimated Time Calculation
  const calculatedDistance = calculateDistance(item.pickup_loc, item.dropoff_loc);
  const distance =
    Number.isFinite(item.distance_km) && Number(item.distance_km) >= 0
      ? Number(item.distance_km)
      : calculatedDistance;
  const distanceLabel = distance === null ? "N/A" : `${distance} km`;
  const estTimeMinutes = distance === null ? null : Math.round((distance / 25) * 60) + 10;

  // Package Attributes Badges
  const badgesList = createElement(
    "ul",
    { class: "badge-group", "aria-label": "Package Attributes" },
    [
      createElement("li", {}, [
        createElement("span", { class: "badge badge-weight" }, [
          item.package_weight !== undefined &&
          item.package_weight !== null &&
          item.package_weight !== ""
            ? `${item.package_weight} kg`
            : "Weight N/A",
        ]),
      ]),
      createElement("li", {}, [
        createElement("span", { class: "badge badge-vehicle" }, [
          item.vehicle_type || "Vehicle N/A",
        ]),
      ]),
      item.is_fragile
        ? createElement("li", {}, [
            createElement("span", { class: "badge badge-fragile" }, ["Fragile"]),
          ])
        : null,
    ].filter(Boolean)
  );

  // Expiry / Timeout Countdown
  const expiryContainer = createElement("div", {
    class: "expiry-countdown",
    role: "timer",
    "aria-live": "off",
  });
  if (status === "CREATED") {
    const expiresAt = item.expires_at ? new Date(item.expires_at).getTime() : NaN;
    if (Number.isFinite(expiresAt)) {
      startCountdown(expiresAt, expiryContainer);
    } else {
      expiryContainer.textContent = "Expiry unavailable";
    }
  }

  // Role-Based Views & Actions
  const cardActions = createElement("footer", { class: "delivery-card-actions" });

  if (userRole === "courier" && status === "CREATED") {
    const claimBtn = Button({
      title: `Claim (${payout})`,
      events: {
        click: async (e: MouseEvent) => {
          e.stopPropagation();
          try {
            await claimDelivery(deliveryId);
            Notify("Delivery claimed successfully!", { type: "success" });
            item.status = "ASSIGNED";
            navigate(`/delivery/${encodeURIComponent(String(deliveryId))}`);
          } catch (err: unknown) {
            Notify(err instanceof Error ? err.message : "Failed to claim delivery.", {
              type: "error",
            });
          }
        },
      },
      classes: "btn-primary",
    });
    claimBtn.setAttribute("aria-label", `Claim delivery ${deliveryId} for ${payout}`);
    cardActions.append(claimBtn);
  } else if (status === "CREATED") {
    let currentUser = "";
    try {
      const stored = JSON.parse(localStorage.getItem("user") || "null") as {
        userid?: string;
        id?: string;
        userId?: string;
      } | null;
      currentUser = stored?.userid || stored?.userId || stored?.id || localStorage.getItem("__userid__") || "";
    } catch {
      currentUser = localStorage.getItem("__userid__") || "";
    }
    const canCancel =
      (item.userid && String(item.userid) === currentUser) ||
      (item.receiver_id && String(item.receiver_id) === currentUser);
    if (!canCancel) {
      // No cancel action for unrelated users.
    } else {
      const cancelBtn = Button({
        title: "Cancel Order",
        events: {
          click: async (e: MouseEvent) => {
            e.stopPropagation();
            if (!(await confirmDeliveryAction("Cancel this delivery request?"))) return;
            try {
              await cancelDelivery(deliveryId);
              Notify("Delivery request cancelled.", { type: "info" });
              item.status = "CANCELLED";
              if (onRenderList) onRenderList();
            } catch (err: unknown) {
              Notify(err instanceof Error ? err.message : "Failed to cancel order.", { type: "error" });
            }
          },
        },
        classes: "btn-secondary",
      });
      cancelBtn.setAttribute("aria-label", `Cancel delivery order ${deliveryId}`);
      cardActions.append(cancelBtn);
    }
  }

  // View Details default link button
  const detailsBtn = Button({
    title: "Details",
    events: { click: () => navigate(`/delivery/${encodeURIComponent(String(deliveryId))}`) },
    classes: "btn-secondary",
  });
  detailsBtn.setAttribute("aria-label", `View details for delivery ${deliveryId}`);
  cardActions.append(detailsBtn);

  const createdAtDate = item.created_at ? new Date(item.created_at) : null;
  const hasValidCreatedAt = createdAtDate && Number.isFinite(createdAtDate.getTime());

  return createElement(
    "article",
    {
      class: "delivery-card",
      "aria-labelledby": `delivery-title-${deliveryId}`,
    },
    [
      createElement("header", { class: "card-header" }, [
        createElement("h2", { id: `delivery-title-${deliveryId}`, class: "card-title" }, [
          `ID: ${deliveryId}`,
        ]),
        createElement("span", { class: `status-badge status-${status.toLowerCase()}` }, [status]),
      ]),
      badgesList,
      createElement("div", { class: "card-body" }, [
        createElement("dl", { class: "delivery-details-list" }, [
          createElement("div", { class: "detail-item" }, [
            createElement("dt", {}, ["Pickup:"]),
            createElement("dd", {}, [
              createElement("address", { class: "address-inline" }, [
                item.pickup_loc?.address || "N/A",
              ]),
            ]),
          ]),
          createElement("div", { class: "detail-item" }, [
            createElement("dt", {}, ["Dropoff:"]),
            createElement("dd", {}, [
              createElement("address", { class: "address-inline" }, [
                item.dropoff_loc?.address || "N/A",
              ]),
            ]),
          ]),
          createElement("div", { class: "detail-item" }, [
            createElement("dt", {}, ["Distance:"]),
            createElement("dd", {}, [
              estTimeMinutes === null
                ? distanceLabel
                : `${distanceLabel} (~${estTimeMinutes} mins)`,
            ]),
          ]),
          createElement("div", { class: "detail-item" }, [
            createElement("dt", {}, ["Created:"]),
            createElement("dd", {}, [
              hasValidCreatedAt
                ? createElement("time", { datetime: createdAtDate?.toISOString() }, [
                    Datex(item.created_at, true),
                  ])
                : "Date unavailable",
            ]),
          ]),
        ]),
        expiryContainer,
      ]),
      cardActions,
    ]
  );
}

// Countdown timer helper
const countdownTimers = new Set<number>();

function formatCountdown(diff: number): { text: string; isoDuration: string } {
  let totalSeconds = Math.max(0, Math.floor(diff / 1000));
  const days = Math.floor(totalSeconds / 86400);
  totalSeconds %= 86400;
  const hours = Math.floor(totalSeconds / 3600);
  totalSeconds %= 3600;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);

  const isoParts: string[] = [];
  if (days > 0) isoParts.push(`${days}D`);
  const timeParts: string[] = [];
  if (hours > 0) timeParts.push(`${hours}H`);
  if (minutes > 0) timeParts.push(`${minutes}M`);
  if (seconds > 0 || timeParts.length === 0) timeParts.push(`${seconds}S`);

  return {
    text: parts.join(" "),
    isoDuration: `P${isoParts.join("")}${timeParts.length ? `T${timeParts.join("")}` : ""}`,
  };
}

function startCountdown(targetTimestamp: number, element: HTMLElement) {
  let timer = 0;
  function update() {
    const diff = targetTimestamp - Date.now();
    if (diff <= 0) {
      element.replaceChildren(createElement("time", { class: "expired-time" }, ["Expired"]));
      countdownTimers.delete(timer);
      if (timer) window.clearInterval(timer);
      return;
    }

    const countdown = formatCountdown(diff);
    element.replaceChildren(
      "Expires in: ",
      createElement("time", { datetime: countdown.isoDuration }, [countdown.text])
    );
  }
  update();
  timer = window.setInterval(update, 1000);
  countdownTimers.add(timer);
}

export function stopDeliveryCountdowns(): void {
  countdownTimers.forEach((timer) => window.clearInterval(timer));
  countdownTimers.clear();
}

// Distance helper calculation (Haversine Formula)
function calculateDistance(locA?: DeliveryLocation, locB?: DeliveryLocation): number | null {
  const latA = Number(locA?.lat);
  const lngA = Number(locA?.lng);
  const latB = Number(locB?.lat);
  const lngB = Number(locB?.lng);
  if (
    ![latA, lngA, latB, lngB].every(Number.isFinite) ||
    (latA === 0 && lngA === 0) ||
    (latB === 0 && lngB === 0)
  ) {
    return null;
  }
  const R = 6371;
  const dLat = (latB - latA) * (Math.PI / 180);
  const dLng = (lngB - lngA) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(latA * (Math.PI / 180)) *
      Math.cos(latB * (Math.PI / 180)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

// Currency formatting helper
function formatDeliveryCurrency(value: unknown): string {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return "Payout N/A";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

// Module-level delivery UI state variables
let savedViewMode: "grid" | "list" | "map" = "grid";
let savedStatusFilter = "ALL";
let savedSortBy = "newest";
let savedSearchQuery = "";
let savedPage = 1;

export const Deliveries = displayDeliveries;
export default displayDeliveries;
