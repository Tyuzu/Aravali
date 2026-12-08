// bookingManager.ts

import "../../../css/subpages/booking.css";
import { createElement } from "../../components/createElement.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import Modal from "../../components/ui/Modal.js";
import Notify from "../../components/ui/Notify.js";
import { fetchUserMeta } from "../../utils/usersMeta.js";
import { genId, bookingStorage, bookingApi } from "./bookingApi.js";
import type { CreateBookingPayload } from "./bookingApi.js";
import { BookingItem, PricingTier, BookingSlot } from "./bookingManager.js";

export interface BookingApiInstance {
    apiListBookings: () => Promise<BookingItem[]>;
    apiCancelBooking: (id: string) => Promise<boolean>;
    apiListTiers: () => Promise<PricingTier[]>;
    apiDeleteTier: (id: string) => Promise<boolean>;
    apiCreateTier: (tier: PricingTier) => Promise<PricingTier>;
    apiListSlots: () => Promise<BookingSlot[]>;
    apiCreateSlot: (slot: BookingSlot) => Promise<BookingSlot>;
    apiDeleteSlot: (id: string) => Promise<boolean>;
    apiGenerateSlotsFromTier: (tierId: string, start: string, end: string) => Promise<BookingSlot[]>;
    apiCreateBooking: (payload: CreateBookingPayload) => Promise<BookingActionResult>;
}

export interface DisplayBookingOptions {
    entityType: string;
    entityId: string;
    entityCategory?: string;
    userId?: string;
    isAdmin?: boolean;
}

type BookingActionResult = { ok: boolean; reason?: string };

type RefreshFunction = () => Promise<any> | void;

const activeSeatCount = (bookings: BookingItem[], predicate: (booking: BookingItem) => boolean): number =>
    bookings.reduce((total, booking) =>
        total + (booking.status !== "cancelled" && predicate(booking) ? (booking.seats || 1) : 0),
    0);

function parseSeatCount(value: unknown, maximum: number): number {
    const parsed = typeof value === "number" ? value : parseInt(String(value || "1"), 10);
    if (!Number.isFinite(parsed) || parsed < 1) {return 1;}
    return Math.min(Math.floor(parsed), Math.max(1, maximum));
}

// ---------- Helpers ----------

function confirmAction(message: string, action: () => any): void {
    if (window.confirm(message)) {
        action();
    }
}

function notifyError(reason?: string, map: Record<string, string> = {}): void {
    const msg = (reason && map?.[reason]) || "Operation failed. Please try again.";
    Notify(msg, { type: "error", duration: 3000 });
}

function notifySuccess(msg: string, duration: number = 2000): void {
    Notify(msg, { type: "success", duration });
}

function withRefresh(action: (...args: any[]) => Promise<any>, refreshers: RefreshFunction[] = []) {
    return async (...args: any[]) => {
        const ok = await action(...args);
        if (ok) {
            for (const fn of refreshers) {
                await fn();
            }
        }
    };
}

// ---------- Bookings list ----------

function createBookingsList(api: BookingApiInstance, userId: string, isAdmin: boolean) {
    const bookingsList = createElement("section", { class: "bookings-list-container" }, []) as HTMLElement;
    let showCancelled = false;

    async function renderBookings(): Promise<void> {
        bookingsList.replaceChildren();
        let bookings: BookingItem[] = [];
        try {
            bookings = await api.apiListBookings();
        } catch (err) {
            bookingsList.appendChild(createElement("div", { class: "error-state" }, ["Failed to load bookings."]));
            return;
        }

        if (!bookings.length) {
            bookingsList.appendChild(createElement("div", { class: "empty-state" }, ["No bookings registered yet."]));
            return;
        }

        const activeBookings = bookings.filter(b => b.status !== "cancelled");
        bookings.sort((a, b) => new Date(`${a.date}T${a.start}`).getTime() - new Date(`${b.date}T${b.start}`).getTime());
        const userIds = [...new Set(bookings.map(b => b.userid))].filter((id): id is string => Boolean(id) && id !== "guest");
        const userMeta = await fetchUserMeta(userIds);
        const totalSeats = activeBookings.reduce((s, b) => s + (b.seats || 1), 0);

        const toggle = createElement("button", {
            type: "button",
            class: "btn btn-small secondary",
            events: {
                click: () => {
                    showCancelled = !showCancelled;
                    renderBookings();
                }
            }
        }, [showCancelled ? "Hide Cancelled" : "View Cancelled Bookings"]);

        const header = createElement("header", { class: "booking-header" }, [
            createElement("h3", {}, [`Total Bookings: ${activeBookings.length} — Slots: ${totalSeats}`]),
            toggle
        ]);
        
        bookingsList.appendChild(header);

        const listContainer = createElement("ul", { class: "bookings-ul" });

        bookings.forEach((b, idx) => {
            if (!showCancelled && b.status === "cancelled") {
                return;
            }

            const isCurrentUser = b.userid === userId;
            const username = b.userid === "guest" ? "Guest" : (userMeta[b.userid]?.username || b.userid);
            const timeRange = b.end && b.end !== b.start ? `${b.start} - ${b.end}` : b.start;
            const seatsNote = (b.seats && b.seats > 1) ? ` (${b.seats} seats)` : "";
            const statusNote = b.status === "cancelled" ? " [CANCELLED]" : "";
            const tierNote = b.tierName ? ` — Tier: ${b.tierName}` : "";
            const label = `${idx + 1}. ${username} — ${b.date} @ ${timeRange}${seatsNote}${statusNote}${tierNote}`;

            const itemChildren: HTMLElement[] = [createElement("span", {}, [label]) as HTMLElement];

            if (isCurrentUser && !isAdmin && b.status !== "cancelled") {
                const cancelBtn = createElement("button", {
                    type: "button",
                    class: "btn btn-small btn-danger",
                    events: {
                        click: () => confirmAction(
                            `Cancel your booking on ${b.date} at ${timeRange}?`,
                            withRefresh(
                                async () => {
                                    try {
                                        const res = await api.apiCancelBooking(b.id);
                                        if (res) {
                                            notifySuccess("Booking cancelled");
                                            return true;
                                        }
                                    } catch (e) {
                                        notifyError();
                                    }
                                    return false;
                                },
                                [renderBookings]
                            )
                        )
                    }
                }, ["Cancel"]);

                itemChildren.push(createElement("div", { class: "slot-actions" }, [cancelBtn]) as HTMLElement);
            }

            const item = createElement("li", {
                class: `booking-item${isCurrentUser ? " booking-item-current" : ""}${b.status === "cancelled" ? " booking-item-cancelled" : ""}`
            }, itemChildren);

            listContainer.appendChild(item);
        });

        bookingsList.appendChild(listContainer);
    }

    return { bookingsList, renderBookings };
}

// ---------- Tier Management (Admin) ----------

function renderTierManager(
    api: BookingApiInstance, 
    container: HTMLElement, 
    refreshSlots: RefreshFunction, 
    entityType: string, 
    entityId: string, 
    onTierChange?: () => void
): void {
    const tierList = createElement("div", { class: "tier-list" });

    async function refreshTiers(): Promise<void> {
        tierList.replaceChildren();
        const tiers = await api.apiListTiers();
        if (!tiers.length) {
            tierList.appendChild(createElement("div", { class: "empty-state" }, ["No pricing tiers defined yet."]));
            return;
        }

        tiers.forEach(tier => {
            const delBtn = createElement("button", {
                type: "button",
                class: "btn btn-small btn-danger",
                events: {
                    click: () => confirmAction(
                        "Delete this tier and all associated slots?",
                        withRefresh(
                            async () => {
                                await api.apiDeleteTier(tier.id);
                                notifySuccess("Tier deleted");
                                onTierChange?.();
                                return true;
                            },
                            [refreshTiers, refreshSlots]
                        )
                    )
                }
            }, ["Delete"]);

            const item = createElement("div", { class: "tier-item" }, [
                createElement("span", {}, [`${tier.name} — $${tier.price}/seat — cap ${tier.capacity}`]),
                delBtn
            ]);
            tierList.appendChild(item);
        });
    }

    // Forms configuration
    const nameInput = createFormGroup({ label: "Tier Name", id: "tier-name", type: "text", placeholder: "Tier name", required: true });
    const priceInput = createFormGroup({ label: "Price ($)", id: "tier-price", type: "number", value: 10, placeholder: "Price", min: 0 });
    const capInput = createFormGroup({ label: "Capacity per Slot", id: "tier-capacity", type: "number", value: 20, placeholder: "Capacity", min: 1 });
    const slotCountInput = createFormGroup({ label: "Slots in Tier", id: "tier-slot-count", type: "number", value: 1, placeholder: "Number of generated slots", min: 1 });
    const addBtn = createElement("button", { type: "submit", class: "btn btn-primary" }, ["Add Tier"]);

    const form = createElement("form", {
        class: "tier-form",
        events: {
            submit: withRefresh(async (e: SubmitEvent) => {
                e.preventDefault();
                const formEl = e.currentTarget as HTMLFormElement;
                const tier: PricingTier = {
                    id: genId(),
                    entityType,
                    entityId,
                    name: (formEl.querySelector("#tier-name") as HTMLInputElement)?.value || "Untitled",
                    price: Math.max(0, parseFloat((formEl.querySelector("#tier-price") as HTMLInputElement)?.value || "0")),
                    capacity: Math.max(1, parseInt((formEl.querySelector("#tier-capacity") as HTMLInputElement)?.value || "1", 10)),
                    slotCount: Math.max(1, parseInt((formEl.querySelector("#tier-slot-count") as HTMLInputElement)?.value || "1", 10)),
                    timeRange: ["09:00", "17:00"],
                    daysOfWeek: [1, 2, 3, 4, 5],
                    features: [],
                    createdAt: Date.now()
                };
                await api.apiCreateTier(tier);
                notifySuccess("Tier added");
                formEl.reset();
                onTierChange?.();
                return true;
            }, [refreshTiers])
        }
    }, [nameInput, priceInput, capInput, slotCountInput, addBtn]);

    const tierSection = createElement("section", { class: "tier-manager-section" }, [
        createElement("h3", {}, ["Pricing Tiers"]),
        form,
        tierList
    ]);

    container.appendChild(tierSection);
    refreshTiers();
}

// ---------- Admin UI ----------

function renderAdminUi(
    api: BookingApiInstance, 
    storage: any, 
    modalContent: HTMLElement, 
    refreshBookings: RefreshFunction, 
    entityType: string, 
    entityId: string
): void {
    const adminSlotsContainer = createElement("div", { class: "admin-slots-container" }, []);

    const renderAdminSlots = async (): Promise<void> => {
        adminSlotsContainer.replaceChildren();
        const [slots, bookings] = await Promise.all([api.apiListSlots(), api.apiListBookings()]);

        if (!slots.length) {
            adminSlotsContainer.appendChild(createElement("div", { class: "empty-state" }, ["No booking slots defined yet."]));
            return;
        }

        slots.sort((a, b) => new Date(`${a.date}T${a.start}`).getTime() - new Date(`${b.date}T${b.start}`).getTime());
        slots.forEach(slot => {
            const bookedSeats = activeSeatCount(bookings, b => b.slotId === slot.id);

            const label = `${slot.date} • ${slot.start}${slot.end ? ` - ${slot.end}` : ""} — ${bookedSeats}/${slot.capacity} [${slot.tierName || "no tier"}]`;

            const delBtn = createElement("button", {
                type: "button",
                class: "btn btn-small btn-danger",
                events: {
                    click: () => confirmAction(
                        "Delete this slot and associated bookings?",
                        withRefresh(
                            async () => {
                                const ok = await api.apiDeleteSlot(slot.id);
                                if (ok) {
                                    notifySuccess("Slot deleted", 1600);
                                    return true;
                                }
                                notifyError();
                                return false;
                            },
                            [renderAdminSlots, refreshBookings]
                        )
                    )
                }
            }, ["Delete"]);

            const item = createElement("div", { class: "slot-row" }, [
                createElement("div", { class: "slot-label" }, [label]),
                createElement("div", { class: "slot-actions" }, [delBtn])
            ]);

            adminSlotsContainer.appendChild(item);
        });
    };

    // Slot generation form
    const tierSelect = createFormGroup({ type: "select", id: "tier-select", label: "Select Tier", required: true });
    const dateRangeStart = createFormGroup({ type: "date", id: "date-start", label: "Start Date", required: true });
    const dateRangeEnd = createFormGroup({ type: "date", id: "date-end", label: "End Date", required: true });
    const genBtn = createElement("button", { type: "submit", class: "btn btn-primary" }, ["Generate Slots"]);

    const tierGenForm = createElement("form", {
        class: "slot-gen-panel",
        events: {
            submit: withRefresh(async (e: SubmitEvent) => {
                e.preventDefault();
                const formEl = e.currentTarget as HTMLFormElement;
                const tierId = (formEl.querySelector("#tier-select") as HTMLSelectElement).value;
                const start = (dateRangeStart.querySelector("input") as HTMLInputElement).value;
                const end = (dateRangeEnd.querySelector("input") as HTMLInputElement).value;

                if (new Date(start) > new Date(end)) {
                    notifyError("invalid-dates", { "invalid-dates": "Start Date must be prior to End Date" });
                    return false;
                }

                await api.apiGenerateSlotsFromTier(tierId, start, end);
                notifySuccess("Slots generated");
                return true;
            }, [renderAdminSlots])
        }
    }, [tierSelect, dateRangeStart, dateRangeEnd, genBtn]);

    // Manual slot creation form
    const manualTierSelect = createFormGroup({ type: "select", id: "manual-tier-select", label: "Tier", required: true });
    const manualDate = createFormGroup({ type: "date", id: "manual-slot-date", label: "Date", required: true });
    const manualStart = createFormGroup({ type: "time", id: "manual-slot-start", label: "Start Time", value: "09:00", required: true });
    const manualEnd = createFormGroup({ type: "time", id: "manual-slot-end", label: "End Time", value: "10:00", required: true });
    const manualCapacity = createFormGroup({ type: "number", id: "manual-slot-capacity", label: "Capacity", value: 20, min: 1, required: true });
    const manualAddBtn = createElement("button", { type: "submit", class: "btn btn-primary" }, ["Add Slot"]);

    const manualSlotForm = createElement("form", {
        class: "slot-gen-panel manual-slot-panel",
        events: {
            submit: withRefresh(async (e: SubmitEvent) => {
                e.preventDefault();
                const formEl = e.currentTarget as HTMLFormElement;
                const tierId = (formEl.querySelector("#manual-tier-select") as HTMLSelectElement).value;
                const date = (formEl.querySelector("#manual-slot-date") as HTMLInputElement).value;
                const start = (formEl.querySelector("#manual-slot-start") as HTMLInputElement).value;
                const end = (formEl.querySelector("#manual-slot-end") as HTMLInputElement).value;
                const capacity = Math.max(1, parseInt((formEl.querySelector("#manual-slot-capacity") as HTMLInputElement).value || "1", 10));

                if (!tierId || !date || !start || !end) {
                    notifyError("missing-fields", { "missing-fields": "Complete every manual slot field." });
                    return false;
                }
                if (end <= start) {
                    notifyError("invalid-dates", { "invalid-dates": "End time must be after start time." });
                    return false;
                }

                const tiers = await api.apiListTiers();
                const tier = tiers.find(item => item.id === tierId);
                await api.apiCreateSlot({
                    id: genId(),
                    entityType,
                    entityId,
                    tierId,
                    tierName: tier?.name,
                    date,
                    start,
                    end,
                    capacity,
                    generated: false
                });
                notifySuccess("Slot added");
                formEl.reset();
                return true;
            }, [renderAdminSlots])
        }
    }, [manualTierSelect, manualDate, manualStart, manualEnd, manualCapacity, manualAddBtn]);

    const tabButtons = createElement("div", { class: "tab-buttons", role: "tablist", "aria-label": "Booking administration" });
    const tabContents = createElement("div", { class: "tab-contents" });

    const slotsTab = createElement("article", {
        id: "booking-slots-tab",
        class: "tab-content active",
        role: "tabpanel",
        "aria-labelledby": "booking-slots-tab-button",
        tabindex: 0
    }, [
        createElement("section", { class: "admin-dashboard slots-admin-panel" }, [
            createElement("h3", {}, ["Manage Slots"]),
            tierGenForm,
            createElement("h3", {}, ["Add a Slot Manually"]),
            manualSlotForm,
            adminSlotsContainer
        ])
    ]);

    const tiersTab = createElement("article", {
        id: "booking-tiers-tab",
        class: "tab-content",
        role: "tabpanel",
        "aria-labelledby": "booking-tiers-tab-button",
        tabindex: 0,
        hidden: true
    });

    const slotsTabButton = createElement("button", {
        id: "booking-slots-tab-button",
        type: "button",
        class: "tab-button active",
        role: "tab",
        "aria-controls": "booking-slots-tab",
        "aria-selected": "true",
        events: { click: () => activateAdminTab("slots") }
    }, ["Manage Slots"]);

    const tiersTabButton = createElement("button", {
        id: "booking-tiers-tab-button",
        type: "button",
        class: "tab-button",
        role: "tab",
        "aria-controls": "booking-tiers-tab",
        "aria-selected": "false",
        events: { click: () => activateAdminTab("tiers") }
    }, ["Manage Tiers"]);

    tabButtons.append(slotsTabButton, tiersTabButton);
    tabContents.append(slotsTab, tiersTab);
    modalContent.append(tabButtons, tabContents);

    function activateAdminTab(tab: "slots" | "tiers"): void {
        const showSlots = tab === "slots";
        slotsTab.classList.toggle("active", showSlots);
        tiersTab.classList.toggle("active", !showSlots);
        slotsTab.hidden = !showSlots;
        tiersTab.hidden = showSlots;
        slotsTabButton.classList.toggle("active", showSlots);
        tiersTabButton.classList.toggle("active", !showSlots);
        slotsTabButton.setAttribute("aria-selected", String(showSlots));
        tiersTabButton.setAttribute("aria-selected", String(!showSlots));
    }

    async function refreshTierDropdown(): Promise<void> {
        const selects = [
            tierSelect.querySelector("select") as HTMLSelectElement,
            manualTierSelect.querySelector("select") as HTMLSelectElement
        ];
        if (selects.some(select => !select)) {return;}

        const tiers = await api.apiListTiers();
        selects.forEach(select => {
            select.replaceChildren(createElement("option", { value: "" }, ["Choose a tier"]));
            tiers.forEach(tier => {
                select.appendChild(createElement("option", { value: tier.id }, [tier.name]));
            });
        });
    }

    renderTierManager(api, tiersTab, renderAdminSlots, entityType, entityId, refreshTierDropdown);
    refreshTierDropdown();
    renderAdminSlots();
}

// ---------- User UI ----------

function renderUserUi(
    api: BookingApiInstance, 
    storage: any, 
    modalContent: HTMLElement, 
    userId: string, 
    refreshBookings: RefreshFunction, 
    entityType: string, 
    entityId: string
): void {
    const slotsContainer = createElement("div", { "data-slots-container": "true", class: "slots-container" }, []);
    modalContent.appendChild(slotsContainer);

    function renderTierBookingSection(tiers: PricingTier[], bookings: BookingItem[]): HTMLElement {
        if (!tiers.length) {
            return createElement("section", { class: "tier-booking-section" }, [
                createElement("h3", {}, ["Book by Tier"]),
                createElement("div", { class: "empty-state" }, ["No tiers available for booking."])
            ]);
        }

        const tierRows = tiers.map(tier => {
            const bookedSeats = bookings
                .filter(b => b.tierId === tier.id && b.status !== "cancelled")
                .reduce((s, bb) => s + (bb.seats || 1), 0);
            const rem = Math.max(0, (tier.capacity || 0) - bookedSeats);

            const dateInput = createFormGroup({ type: "date", id: `tier-date-${tier.id}`, label: "Date", required: true });
            const seatsInput = createFormGroup({
                type: "number",
                id: `tier-seats-${tier.id}`,
                label: "Seats",
                value: 1,
                additionalProps: { min: 1, max: rem > 0 ? rem : 1, class: "small-input input" }
            });

            const bookBtn = createElement("button", {
                type: "submit",
                class: `btn btn-small ${rem <= 0 ? "btn-secondary" : "btn-primary"}`,
                disabled: rem <= 0
            }, [rem <= 0 ? "Full" : `Book Tier (${rem} left)`]);

            const form = createElement("form", {
                class: "tier-booking-form",
                events: {
                    submit: withRefresh(async (e: SubmitEvent) => {
                        e.preventDefault();
                        if (rem <= 0) {return false;}

                        const formEl = e.currentTarget as HTMLFormElement;
                        const dateValue = (formEl.querySelector(`#tier-date-${tier.id}`) as HTMLInputElement).value;
                        if (!dateValue) {
                            notifyError("missing-date", { "missing-date": "Please select a booking date." });
                            return false;
                        }

                        const bookedForDate = activeSeatCount(bookings,
                            b => b.tierId === tier.id && b.date === dateValue);
                        const remainingForDate = Math.max(0, (tier.capacity || 0) - bookedForDate);
                        if (remainingForDate <= 0) {return false;}

                        const seatsToBook = parseSeatCount(
                            (formEl.querySelector(`#tier-seats-${tier.id}`) as HTMLInputElement).value,
                            remainingForDate
                        );

                        const payload: CreateBookingPayload = {
                            userid: userId,
                            entityType,
                            entityId,
                            tierId: tier.id,
                            date: dateValue,
                            start: tier.timeRange?.[0] || "09:00",
                            end: tier.timeRange?.[1] || tier.timeRange?.[0] || "09:00",
                            seats: seatsToBook,
                            pricePaid: tier.price
                        };
                        const res = await api.apiCreateBooking(payload);
                        if (!res.ok) {
                            notifyError(res.reason, {
                                "tier-missing": "Tier no longer available.",
                                "tier-full": "This tier is fully booked for the selected date.",
                                "date-full": "Bookings are full on that date.",
                                "one-per-day": "You already have a booking on that date.",
                                "vendor-unavailable": "Vendor is unavailable on that date."
                            });
                            return false;
                        }
                        notifySuccess("Booking confirmed!");
                        return true;
                    }, [refreshBookings, refreshSlots])
                }
            }, [dateInput, seatsInput, bookBtn]);

            return createElement("div", { class: "tier-row" }, [
                createElement("div", { class: "tier_label" }, [
                    `${tier.name} — $${tier.price}/seat — ${bookedSeats}/${tier.capacity} taken` +
                    `${tier.timeRange?.[0] ? ` — ${tier.timeRange[0]}${tier.timeRange[1] ? ` - ${tier.timeRange[1]}` : ""}` : ""}`
                ]),
                form
            ]);
        });

        return createElement("section", { class: "tier-booking-section" }, [
            createElement("h3", {}, ["Book by Tier"]),
            ...tierRows
        ]);
    }

    async function refreshSlots(): Promise<void> {
        slotsContainer.replaceChildren();
        const [slots, bookings, tiers] = await Promise.all([
            api.apiListSlots(), api.apiListBookings(), api.apiListTiers()
        ]);

        if (!slots.length) {
            slotsContainer.appendChild(createElement("div", { class: "empty-state" }, ["No predefined slots available."]));
        } else {
            slots.sort((a, b) => new Date(`${a.date}T${a.start}`).getTime() - new Date(`${b.date}T${b.start}`).getTime());
            for (const slot of slots) {
                const tier = tiers.find(t => t.id === slot.tierId);
                const bookedSeats = activeSeatCount(bookings, b => b.slotId === slot.id);
                const rem = Math.max(0, (slot.capacity || 0) - bookedSeats);

                const seatsInput = createFormGroup({
                    type: "number",
                    id: `seats-${slot.id}`,
                    label: "Seats",
                    value: 1,
                    additionalProps: { min: 1, max: rem > 0 ? rem : 1, class: "small-input input" }
                });

                const btn = createElement("button", {
                    type: "submit",
                    class: `btn btn-small ${rem <= 0 ? "btn-secondary" : "btn-primary"}`,
                    disabled: rem <= 0
                }, [rem <= 0 ? "Full" : `Book (${rem} left)`]);

                const form = createElement("form", {
                    class: "slot-actions",
                    events: {
                        submit: withRefresh(async (e: SubmitEvent) => {
                            e.preventDefault();
                            if (rem <= 0) {return false;}
                            const formEl = e.currentTarget as HTMLFormElement;
                            const seatsToBook = parseSeatCount(
                                (formEl.querySelector(`#seats-${slot.id}`) as HTMLInputElement).value,
                                rem
                            );
                            const payload: CreateBookingPayload = {
                                userid: userId,
                                entityType,
                                entityId,
                                slotId: slot.id,
                                date: slot.date,
                                start: slot.start,
                                end: slot.end || undefined,
                                seats: seatsToBook,
                                tierId: slot.tierId
                            };
                            const res = await api.apiCreateBooking(payload);
                            if (!res.ok) {
                                notifyError(res.reason, {
                                    "slot-missing": "Slot no longer available.",
                                    "slot-full": "Slot is full.",
                                    "already-slot": "You already booked this slot.",
                                    "one-per-day": "You already have a booking on that date.",
                                    "tier-full": "This tier is fully booked for the selected date.",
                                    "date-full": "Bookings are full on that date.",
                                    "vendor-unavailable": "Vendor is unavailable on that date."
                                });
                                return false;
                            }
                            notifySuccess("Booking confirmed!");
                            return true;
                        }, [refreshBookings, refreshSlots])
                    }
                }, [seatsInput, btn]);

                const slotRow = createElement("div", { class: "slot-row" }, [
                    createElement("div", { class: "slot-label" }, [
                        `${slot.date} • ${slot.start}${slot.end ? ` - ${slot.end}` : ""} — ${bookedSeats}/${slot.capacity} taken — ${tier?.name || "No tier"} ($${tier?.price || 0})`
                    ]),
                    form
                ]);

                slotsContainer.appendChild(slotRow);
            }
        }

        const tierSection = renderTierBookingSection(tiers, bookings);
        slotsContainer.appendChild(tierSection);
    }

    refreshSlots();
}

// ---------- Modal ----------

function openBookingModal(
    api: BookingApiInstance,
    storage: any,
    entityType: string,
    entityId: string,
    entityCategory?: string,
    userId: string = "guest",
    isAdmin: boolean = false,
    refreshBookings?: RefreshFunction
): void {
    const content = createElement("div", { class: "booking-modal-body" }, []);

    if (isAdmin) {
        renderAdminUi(api, storage, content, refreshBookings ?? (() => {}), entityType, entityId);
    } else {
        renderUserUi(api, storage, content, userId, refreshBookings ?? (() => {}), entityType, entityId);
    }

    Modal({
        title: isAdmin ? `Manage Booking for ${entityCategory || "Entity"}` : `Book Slot for ${entityCategory || "Entity"}`,
        content,
        size: "large",
        closeOnOverlayClick: true,
        showHeader: true,
        showCloseButton: true,
        autofocus: false
    });
}

// ---------- Main Entry ----------

export function displayBooking(
    { entityType, entityId, entityCategory, userId = "guest", isAdmin = false }: DisplayBookingOptions,
    bookingContainer: HTMLElement
): { refresh: RefreshFunction } {
    const storage = bookingStorage(entityType, entityId);
    const api = bookingApi(entityType, entityId, storage, userId);

    const { bookingsList, renderBookings } = createBookingsList(api, userId, isAdmin);

    const actionBtn = createElement("button", {
        type: "button",
        class: "buttonx btn-primary",
        events: {
            click: () => openBookingModal(api, storage, entityType, entityId, entityCategory, userId, isAdmin, renderBookings)
        }
    }, [isAdmin ? "Manage Booking" : "Book Now"]);

    bookingContainer.replaceChildren();
    bookingContainer.appendChild(bookingsList);
    renderBookings();
    bookingContainer.appendChild(actionBtn);

    return { refresh: renderBookings };
}