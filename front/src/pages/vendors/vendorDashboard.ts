import "../../../css/subpages/vendorDashboard.css";
import { createElement } from "../../components/createElement.js";
import Notify from "../../components/ui/Notify.js";
import { getState } from "../../state/state.js";
import {
  fetchMyVendor,
  getMyVendorRequests,
  fetchAvailability,
  updateVendorHiringStatus,
  deleteAvailability,
  createAvailability,
} from "../../services/vendors/vendorService.js";
import { openEditVendorProfile } from "../../services/vendors/vendor-integration.js";

interface VendorProfile {
  vendorid?: string;
  name?: string;
  category?: string;
  description?: string;
  location?: string;
  email?: string;
  phone?: string;
  rating?: number;
  rating_count?: number;
  verified?: boolean;
}

interface Booking {
  hiringid?: string;
  eventid?: string;
  status?: string;
  vendor_name?: string;
  hired_at?: string;
  created_at?: string;
}

interface AvailabilitySlot {
  slotid?: string;
  start_date?: string;
  end_date?: string;
  notes?: string;
}

interface VendorRequestsResponse {
  requests?: Booking[];
}

interface AvailabilityResponse {
  slots?: AvailabilitySlot[];
}

interface VendorMutationResponse {
  success?: boolean;
  error?: string;
}

function statusLabel(status?: string): string {
  const normalized = String(status || "pending").toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function formatDate(value?: string): string {
  if (!value) {
    return "Not scheduled";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export async function VendorDashboard(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  if (!isLoggedIn) {
    contentContainer.append(
      createElement("div", { class: "vendor-dashboard vendor-dashboard-empty" }, [
        createElement("h2", {}, "Vendor Dashboard"),
        createElement("p", {}, "Sign in to manage your vendor profile and bookings."),
        createElement("a", { href: "/login", class: "btn-primary" }, "Sign In"),
      ])
    );
    return;
  }

  const page = createElement("div", { class: "vendor-dashboard" }) as HTMLElement;
  page.append(
    createElement("div", { class: "vendor-dashboard-loading" }, "Loading vendor dashboard…")
  );
  contentContainer.append(page);

  try {
    const [profileResponse, requestsResponse] = await Promise.all([
      fetchMyVendor(),
      getMyVendorRequests<VendorRequestsResponse>(),
    ]);

    const vendor = (profileResponse?.vendor || {}) as VendorProfile;
    const vendorId = vendor.vendorid;

    if (!vendorId) {
      page.replaceChildren();
      page.append(
        createElement("div", { class: "vendor-dashboard-empty" }, [
          createElement("h2", {}, "Vendor Dashboard"),
          createElement(
            "p",
            {},
            "Register as a vendor to see bookings, requests, and availability."
          ),
          createElement("a", { href: "/vendors", class: "btn-primary" }, "Register as a Vendor"),
        ])
      );
      return;
    }

    const bookings = (
      Array.isArray(requestsResponse?.requests) ? requestsResponse.requests : []
    ) as Booking[];
    const availabilityResponse = await fetchAvailability<AvailabilityResponse>(vendorId);
    const slots = (
      Array.isArray(availabilityResponse?.slots) ? availabilityResponse.slots : []
    ) as AvailabilitySlot[];

    renderDashboard(page, vendor, vendorId, bookings, slots);
  } catch (error: unknown) {
    console.error("Unable to load vendor dashboard:", error);
    page.replaceChildren();
    page.append(
      createElement("div", { class: "vendor-dashboard-empty" }, [
        createElement("h2", {}, "Vendor Dashboard"),
        createElement(
          "p",
          {},
          "A vendor profile could not be loaded. Register or try again from the vendors page."
        ),
        createElement("a", { href: "/vendors", class: "btn-primary" }, "Open Vendors"),
      ])
    );
  }
}

function renderDashboard(
  page: HTMLElement,
  vendor: VendorProfile,
  vendorId: string,
  bookings: Booking[],
  initialSlots: AvailabilitySlot[]
): void {
  page.replaceChildren();

  const currentStatus = (value: Booking) => String(value.status || "pending").toLowerCase();
  const pending = bookings.filter((item) => currentStatus(item) === "pending").length;
  const accepted = bookings.filter((item) =>
    ["accepted", "hired", "completed"].includes(currentStatus(item))
  ).length;
  const completed = bookings.filter((item) => currentStatus(item) === "completed").length;

  const header = createElement("header", { class: "vendor-dashboard-header" }, [
    createElement("div", {}, [
      createElement("p", { class: "vendor-dashboard-eyebrow" }, "Vendor workspace"),
      createElement("h1", {}, vendor.name || "My Vendor Business"),
    ]),
    createElement(
      "button",
      {
        type: "button",
        class: "btn-secondary vendor-dashboard-edit",
        events: {
          click: () => {
            const userId = (getState("userid") as string) || "";
            void openEditVendorProfile(
              userId,
              vendor as unknown as Record<string, any>,
              async () => {
                const [profileResponse, requestsResponse, availabilityResponse] = await Promise.all(
                  [
                    fetchMyVendor(),
                    getMyVendorRequests<VendorRequestsResponse>(),
                    fetchAvailability<AvailabilityResponse>(vendorId),
                  ]
                );
                const updatedVendor = (profileResponse?.vendor || vendor) as VendorProfile;
                const updatedBookings = (
                  Array.isArray(requestsResponse?.requests) ? requestsResponse.requests : []
                ) as Booking[];
                const updatedSlots = (
                  Array.isArray(availabilityResponse?.slots) ? availabilityResponse.slots : []
                ) as AvailabilitySlot[];
                renderDashboard(
                  page,
                  updatedVendor,
                  updatedVendor.vendorid || vendorId,
                  updatedBookings,
                  updatedSlots
                );
              }
            );
          },
        },
      },
      "Edit Profile"
    ),
  ]);

  const stats = createElement("section", { class: "vendor-dashboard-stats" });
  [
    [String(pending), "Pending requests"],
    [String(accepted), "Active & accepted"],
    [String(completed), "Completed"],
    [String(bookings.length), "Total bookings"],
  ].forEach(([value, label]) => {
    stats.append(
      createElement("article", { class: "vendor-stat-card" }, [
        createElement("strong", {}, value),
        createElement("span", {}, label),
      ])
    );
  });

  const profileCard = createElement("aside", { class: "vendor-dashboard-profile" }, [
    createElement(
      "div",
      { class: "vendor-profile-status" },
      vendor.verified ? "Verified" : "Pending verification"
    ),
    createElement("h2", {}, vendor.name || "Vendor"),
    createElement("p", { class: "vendor-profile-category" }, vendor.category || "General vendor"),
    createElement(
      "p",
      { class: "vendor-profile-rating" },
      `★ ${Number(vendor.rating || 0).toFixed(1)} · ${vendor.rating_count || 0} reviews`
    ),
    createElement(
      "p",
      { class: "vendor-profile-location" },
      vendor.location || "Location not provided"
    ),
  ]);

  const bookingsCard = createElement("section", { class: "vendor-dashboard-bookings" });
  bookingsCard.append(
    createElement("div", { class: "vendor-section-heading" }, [
      createElement("h2", {}, "Bookings & Requests"),
      createElement("span", {}, `${bookings.length} total`),
    ])
  );

  const activeBookings = bookings.filter((booking) =>
    ["pending", "accepted", "hired"].includes(currentStatus(booking))
  );
  const historyBookings = bookings.filter((booking) =>
    ["completed", "rejected", "cancelled"].includes(currentStatus(booking))
  );

  if (!activeBookings.length) {
    bookingsCard.append(
      createElement(
        "div",
        { class: "vendor-dashboard-empty-inline" },
        "No active booking requests."
      )
    );
  } else {
    activeBookings
      .slice()
      .sort((a, b) =>
        String(b.created_at || b.hired_at || "").localeCompare(
          String(a.created_at || a.hired_at || "")
        )
      )
      .forEach((booking) => {
        const status = currentStatus(booking);
        const card = createElement("article", { class: "vendor-booking-card" }, [
          createElement("div", { class: "vendor-booking-main" }, [
            createElement("h3", {}, `Event ${booking.eventid || "Unknown"}`),
            createElement(
              "p",
              {},
              `Requested ${formatDate(booking.hired_at || booking.created_at)}`
            ),
          ]),
          createElement("span", { class: `vendor-status status-${status}` }, statusLabel(status)),
        ]) as HTMLElement;

        if (status === "pending") {
          const actions = createElement("div", { class: "vendor-booking-actions" }) as HTMLElement;
          const accept = createElement(
            "button",
            {
              type: "button",
              class: "btn-primary",
              events: {
                click: () => void updateBooking(booking, "accepted", page, vendor, vendorId),
              },
            },
            "Accept"
          ) as HTMLButtonElement;
          const reject = createElement(
            "button",
            {
              type: "button",
              class: "btn-danger",
              events: {
                click: () => void updateBooking(booking, "rejected", page, vendor, vendorId),
              },
            },
            "Reject"
          ) as HTMLButtonElement;
          actions.append(accept, reject);
          card.append(actions);
        } else if (status === "accepted" || status === "hired") {
          const eventLink = createElement(
            "a",
            { href: `/event/${booking.eventid}`, class: "vendor-booking-link" },
            "View Event"
          ) as HTMLAnchorElement;
          card.append(eventLink);
        }

        bookingsCard.append(card);
      });
  }

  const historyCard = createElement("section", { class: "vendor-dashboard-history" });
  historyCard.append(
    createElement("div", { class: "vendor-section-heading" }, [
      createElement("h2", {}, "Booking History"),
      createElement("span", {}, `${historyBookings.length} archived`),
    ])
  );

  if (!historyBookings.length) {
    historyCard.append(
      createElement(
        "div",
        { class: "vendor-dashboard-empty-inline" },
        "Completed and declined bookings will appear here."
      )
    );
  } else {
    historyBookings
      .slice()
      .sort((a, b) =>
        String(b.created_at || b.hired_at || "").localeCompare(
          String(a.created_at || a.hired_at || "")
        )
      )
      .forEach((booking) => {
        const status = currentStatus(booking);
        const card = createElement("article", { class: "vendor-history-card" }, [
          createElement("div", { class: "vendor-history-main" }, [
            createElement("h3", {}, `Event ${booking.eventid || "Unknown"}`),
            createElement(
              "p",
              {},
              `${status === "completed" ? "Completed" : statusLabel(status)} · ${formatDate(booking.hired_at || booking.created_at)}`
            ),
          ]),
          createElement("span", { class: `vendor-status status-${status}` }, statusLabel(status)),
          createElement(
            "a",
            { href: `/event/${booking.eventid}`, class: "vendor-history-link" },
            "View Event"
          ),
        ]);
        historyCard.append(card);
      });
  }

  const availabilityCard = createElement("section", { class: "vendor-dashboard-availability" });
  renderAvailability(availabilityCard, vendorId, initialSlots);

  page.append(
    header,
    stats,
    createElement("div", { class: "vendor-dashboard-grid" }, [
      profileCard,
      createElement("div", { class: "vendor-dashboard-content" }, [
        bookingsCard,
        historyCard,
        availabilityCard,
      ]),
    ])
  );
}

async function updateBooking(
  booking: Booking,
  status: "accepted" | "rejected",
  page: HTMLElement,
  vendor: VendorProfile,
  vendorId: string
): Promise<void> {
  if (!booking.hiringid) {
    return;
  }
  try {
    const response: VendorMutationResponse = await updateVendorHiringStatus<VendorMutationResponse>(
      booking.hiringid,
      status
    );
    if (response?.success === false) {
      throw new Error(response.error || "Could not update booking.");
    }
    Notify(`Booking ${status} successfully.`, { type: "success", duration: 3000 });
    const requests = await getMyVendorRequests<VendorRequestsResponse>();
    const availability = await fetchAvailability<AvailabilityResponse>(vendorId);
    renderDashboard(page, vendor, vendorId, requests?.requests || [], availability?.slots || []);
  } catch (error: unknown) {
    Notify(error instanceof Error ? error.message : "Could not update booking.", {
      type: "error",
      duration: 3000,
    });
  }
}

function renderAvailability(
  container: HTMLElement,
  vendorId: string,
  slots: AvailabilitySlot[]
): void {
  container.replaceChildren();
  container.append(
    createElement("div", { class: "vendor-section-heading" }, [
      createElement("h2", {}, "Availability"),
      createElement("span", {}, `${slots.length} slots`),
    ])
  );

  const form = createElement("form", {
    class: "vendor-dashboard-availability-form",
  }) as HTMLFormElement;
  form.append(
    createElement("label", {}, [
      createElement("span", {}, "Start date"),
      createElement("input", { type: "date", name: "start_date", required: true }),
    ]),
    createElement("label", {}, [
      createElement("span", {}, "End date"),
      createElement("input", { type: "date", name: "end_date", required: true }),
    ]),
    createElement("label", {}, [
      createElement("span", {}, "Notes"),
      createElement("input", { type: "text", name: "notes", placeholder: "Optional" }),
    ]),
    createElement("button", { type: "submit", class: "btn-primary" }, "Add Availability")
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const startDate = String(data.get("start_date") || "");
    const endDate = String(data.get("end_date") || "");
    if (!startDate || !endDate) {
      return;
    }
    try {
      await createAvailability(vendorId, {
        start_date: startDate,
        end_date: endDate,
        notes: String(data.get("notes") || ""),
      });
      const response = await fetchAvailability<AvailabilityResponse>(vendorId);
      renderAvailability(container, vendorId, Array.isArray(response?.slots) ? response.slots : []);
      Notify("Availability added.", { type: "success", duration: 2500 });
    } catch (error: unknown) {
      Notify(error instanceof Error ? error.message : "Could not add availability.", {
        type: "error",
        duration: 3000,
      });
    }
  });

  const list = createElement("div", { class: "vendor-availability-list" }) as HTMLElement;
  if (!slots.length) {
    list.append(
      createElement(
        "p",
        { class: "vendor-dashboard-empty-inline" },
        "No availability slots configured."
      )
    );
  } else {
    slots.forEach((slot) => {
      const row = createElement("div", { class: "vendor-availability-row" }, [
        createElement("div", {}, [
          createElement(
            "strong",
            {},
            `${formatDate(slot.start_date)} – ${formatDate(slot.end_date)}`
          ),
          createElement("span", {}, slot.notes || "Available"),
        ]),
      ]) as HTMLElement;
      const remove = createElement(
        "button",
        {
          type: "button",
          class: "btn-link",
          events: {
            click: async () => {
              if (!slot.slotid) {
                return;
              }
              try {
                await deleteAvailability(vendorId, slot.slotid);
                const response = await fetchAvailability<AvailabilityResponse>(vendorId);
                renderAvailability(
                  container,
                  vendorId,
                  Array.isArray(response?.slots) ? response.slots : []
                );
                Notify("Availability removed.", { type: "success", duration: 2500 });
              } catch (error: unknown) {
                Notify(error instanceof Error ? error.message : "Could not remove availability.", {
                  type: "error",
                  duration: 3000,
                });
              }
            },
          },
        },
        "Remove"
      ) as HTMLButtonElement;
      row.append(remove);
      list.append(row);
    });
  }

  container.append(form, list);
}
