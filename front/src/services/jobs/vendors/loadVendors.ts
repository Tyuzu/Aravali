import Notify from "../../../components/ui/Notify.js";
import { fetchEventVendors, fetchVendors } from "./vendorService.js";
import { getVendorId, getVendorName, normalizeVendorList } from "./vendorUtils.js";
import { renderVendorCard } from "./vendorCardComponent.js";
import { createElement } from "../../../components/createElement.js";

interface VendorHiringRecord {
    status?: string;
    [key: string]: any;
}

interface LoadVendorsOptions {
    onHireSuccess?: () => void;
    isCreator?: boolean;
}

function getVendorHiringRecord(vendorId: string, eventVendors: any[]): VendorHiringRecord | undefined {
    return eventVendors.find((eventVendor) => String(getVendorId(eventVendor)) === String(vendorId));
}

/**
 * Loads, verifies, handles structural layouts, and handles initialization of vendor directory data structures.
 */
export async function loadVendors(eventId?: string, isLoggedIn: boolean = true, options: LoadVendorsOptions = {}): Promise<HTMLElement> {
    const { onHireSuccess, isCreator = false } = options;

    const container = createElement("div", { id: "vendors-list", class: "vendors-list" }) as HTMLElement;

    const toolbar = createElement("div", { class: "vendors-toolbar" }) as HTMLElement;
    const searchInput = createElement("input", {
        type: "search",
        class: "vendors-search",
        placeholder: "Search vendors, services, or locations...",
        "aria-label": "Search vendors"
    }) as HTMLInputElement;
    const categorySelect = createElement("select", {
        class: "vendors-category-filter",
        "aria-label": "Filter vendors by category"
    }) as HTMLSelectElement;
    categorySelect.appendChild(createElement("option", { value: "" }, "All categories") as HTMLOptionElement);

    toolbar.append(searchInput, categorySelect);
    container.appendChild(toolbar);

    let vendors: any[] = [];
    let eventVendors: any[] = [];

    // 1. Fetch data arrays asynchronously
    try {
        const vendorsResponse = await fetchVendors();
        vendors = normalizeVendorList(vendorsResponse);

        if (eventId && isCreator) {
            try {
                const eventVendorsResponse = await fetchEventVendors(eventId);
                eventVendors = normalizeVendorList(eventVendorsResponse);
            } catch (err) {
                console.error("Failed to load event vendors context:", err);
            }
        }
    } catch (error) {
        console.error("Failed to load vendors:", error);
        Notify("Failed to load vendors.", { type: "error", duration: 3000 });
        container.appendChild(createElement("div", { class: "no-vendors-message" }, "Failed to load vendors."));
        return container;
    }

    // 2. State Validations
    if (!vendors || vendors.length === 0) {
        const emptyMessage = isCreator
            ? "No vendors have registered yet."
            : "No vendors available yet. List yourself below to become the first vendor!";
        container.appendChild(createElement("div", { class: "no-vendors-message" }, emptyMessage));
        return container;
    }

    // 3. Render Node Elements
    const resultCount = createElement("p", { class: "vendors-result-count" }) as HTMLElement;
    const vendorGrid = createElement("div", { class: "vendor-grid" });

    const categorySet = new Set<string>();
    vendors.forEach((vendor) => {
        const category = String(vendor?.category || "Other").trim();
        if (category) {categorySet.add(category);}
    });
    [...categorySet].sort((a, b) => a.localeCompare(b)).forEach((category) => {
        categorySelect.appendChild(createElement("option", { value: category }, category) as HTMLOptionElement);
    });

    const renderGrid = () => {
        vendorGrid.replaceChildren();
        const search = searchInput.value.trim().toLowerCase();
        const category = categorySelect.value;
        let visibleCount = 0;

        vendors.forEach((vendor) => {
            const vendorCategory = String(vendor?.category || "General");
            const searchable = [getVendorName(vendor), vendorCategory, vendor?.description, vendor?.location]
                .map((value) => String(value || "").toLowerCase())
                .join(" ");

            if (category && vendorCategory !== category) {return;}
            if (search && !searchable.includes(search)) {return;}

            visibleCount += 1;
            const vendorId = getVendorId(vendor);
            const hiringRecord = eventId && vendorId ? getVendorHiringRecord(vendorId, eventVendors) : null;
            vendorGrid.appendChild(renderVendorCard(vendor, {
                vendorId,
                vendorName: getVendorName(vendor),
                hired: Boolean(hiringRecord),
                hiringStatus: hiringRecord?.status,
                isCreator,
                eventId,
                isLoggedIn,
                onHireSuccess
            }));
        });

        resultCount.textContent = `${visibleCount} vendor${visibleCount === 1 ? "" : "s"} found`;
        if (visibleCount === 0) {
            vendorGrid.appendChild(createElement("div", { class: "no-vendors-message no-vendors-filtered" }, "No vendors match your search."));
        }
    };

    searchInput.addEventListener("input", renderGrid);
    categorySelect.addEventListener("change", renderGrid);
    container.append(resultCount, vendorGrid);
    renderGrid();

    return container;
}