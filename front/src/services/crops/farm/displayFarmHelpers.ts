import { apiFetch } from "../../../api/api.js";
import { createElement } from "../../../components/createElement.js";
import Button from "../../../components/base/Button.js";
import { navigate } from "../../../routes/navigate.js";
import { addToCart, isValidCartQuantity } from "../../cart/addToCart.js";
import { getState } from "../../../state/state.js";
import { renderFarmCropCard } from "../crop/farmCropCard.js";
import type { AvailabilitySchedule, Crop, Farm, PriceHistory } from "../types.js";
import Modal from "../../../components/ui/Modal.js";
import Notify from "../../../components/ui/Notify.js";
import { createCommonCropForm, type CropData } from "../crop/createOrEditCrop.js"; // adjust path to match your folder layout

const MAX_CART_QUANTITY = 99;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

export type { AvailabilitySchedule, Crop, Farm, PriceHistory };
export type SortCriterion = "name" | "price" | "quantity" | "age" | string;

export interface FarmRenderOptions {
  onEditFarm?: ((farm: Farm) => void) | null;
  onEditCrop?: ((farmId: string | number, crop: Crop, editcon: HTMLElement) => void) | null;
  onCropsChanged?: (() => void | Promise<void>) | null;
}

// ─────────── Date & numeric utilities ───────────
function parseValidDate(dateValue?: string | number | Date): Date | null {
  if (dateValue === undefined || dateValue === null || dateValue === "") {
    return null;
  }

  const parsed = dateValue instanceof Date ? dateValue : new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getAgeInDays(dateValue?: string | number | Date): number {
  const parsed = parseValidDate(dateValue);
  if (!parsed) {
    return 0;
  }

  return Math.floor((Date.now() - parsed.getTime()) / MS_PER_DAY);
}

function getNumericValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function getFinalPrice(crop: Crop): number {
  const original = Math.max(0, getNumericValue(crop?.price));
  const rawDiscount = getNumericValue(crop?.discount);
  const clampedDiscount = Math.min(100, Math.max(0, rawDiscount));
  return original - (original * clampedDiscount) / 100;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

// ─────────── Availability Widget Helper ───────────
export function renderAvailabilityWidget(availability?: AvailabilitySchedule): HTMLElement | null {
  if (!availability) {
    return null;
  }

  const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  const listItems: HTMLElement[] = [];

  for (const day of days) {
    const dayData = availability[day];
    if (dayData?.enabled) {
      const dayName = day.charAt(0).toUpperCase() + day.slice(1);
      const hoursText = dayData.from && dayData.to ? `${dayData.from} - ${dayData.to}` : "Open";
      listItems.push(
        createElement("li", { class: "availability-item" }, [
          createElement("span", { class: "day-name" }, [`${dayName}: `]),
          createElement("span", { class: "day-hours" }, [hoursText]),
        ]) as HTMLElement
      );
    }
  }

  if (listItems.length === 0) {
    return null;
  }

  return createElement("div", { class: "availability-widget" }, [
    createElement("strong", { class: "availability-title" }, ["🕒 Operating Hours"]),
    createElement("ul", { class: "availability-list" }, listItems),
  ]) as HTMLElement;
}

// ─────────── Farm details ───────────
export function renderFarmDetails(
  farm: Farm = {} as Farm,
  isCreator: boolean = false,
  onEditFarm: ((farm: Farm) => void) | null = null
): HTMLElement {
  const daysAgo = getAgeInDays(farm.updatedAt);
  const freshness =
    daysAgo < 2
      ? "🟢 Updated today"
      : daysAgo < 7
        ? "🟡 Updated this week"
        : `🔴 Updated ${daysAgo} days ago`;

  const actions: HTMLElement[] = [];

  if (isCreator && farm.farmid) {
    actions.push(
      Button({
        title: "✏️ Edit",
        id: `edit-${farm.farmid}`,
        classes: "buttonx",
        events: {
          click: () => {
            if (typeof onEditFarm === "function") {
              onEditFarm(farm);
            }
          },
        },
      }),
      Button({
        title: "🗑️ Delete",
        id: `delete-${farm.farmid}`,
        classes: "buttonx",
        events: {
          click: async () => {
            const ok = window.confirm?.(`Delete farm "${farm.name}"?`);
            if (!ok) {
              return;
            }

            try {
              const res = await apiFetch<{ success: boolean }>(
                `/farms/farm/${encodeURIComponent(String(farm.farmid))}`,
                "DELETE"
              );
              if (res?.success) {
                Notify(`Deleted farm "${farm.name || "Farm"}".`, {
                  type: "success",
                  dismissible: true,
                });
                navigate("/farms");
              } else {
                Notify("Could not delete farm.", { type: "error", dismissible: true });
              }
            } catch (error: unknown) {
              Notify(getErrorMessage(error, "Failed to delete farm."), {
                type: "error",
                dismissible: true,
              });
            }
          },
        },
      })
    );
  }

  const detailChildren = [
    createElement("h2", {}, [farm.name || "Farm"]),
    createElement("p", {}, [`📍 Location: ${farm.location || "N/A"}`]),
    createElement("p", {}, [`📃 Description: ${farm.description || "N/A"}`]),
    createElement("p", {}, [`👤 Owner: ${farm.owner || "N/A"}`]),
    createElement("p", {}, [`📞 Contact: ${farm.contact || "N/A"}`]),
    farm.practice ? createElement("p", {}, [`🌱 Practice: ${farm.practice}`]) : null,
    renderAvailabilityWidget(farm.availability),
    farm.social
      ? createElement("p", {}, [
          "🔗 ",
          createElement(
            "a",
            {
              href: farm.social,
              target: "_blank",
              rel: "noopener noreferrer",
            },
            ["Visit farm page"]
          ),
        ])
      : null,
    createElement("p", {}, [freshness]),
    actions.length ? createElement("div", { class: "farm-actions" }, actions) : null,
  ].filter((child): child is HTMLElement => child !== null);

  return createElement("div", { class: "farm-detail" }, detailChildren) as HTMLElement;
}

// ─────────── Crop summary ───────────
export function renderCropSummary(crops: Crop[] = []): HTMLElement {
  const total = crops.length;
  const inStock = crops.filter((crop) => getNumericValue(crop?.quantity) > 0).length;

  const avgPrice =
    total > 0
      ? (crops.reduce((sum, crop) => sum + getFinalPrice(crop), 0) / total).toFixed(2)
      : "0.00";

  return createElement("div", { class: "crop-summary" }, [
    createElement("p", {}, [`🌱 ${total} crops`]),
    createElement("p", {}, [`📦 ${inStock} in stock`]),
    createElement("p", {}, [`💸 Avg. Price: ₹${avgPrice}`]),
  ]) as HTMLElement;
}

// ─────────── Crop emoji distribution ───────────
export function renderCropEmojiMap(crops: Crop[] = []): HTMLElement {
  const emoji = ["🥔", "🌾", "🍅", "🌽", "🥬", "🍆", "🥕", "🌹"];
  const counts: Record<string, number> = {};

  for (const crop of crops) {
    const name = crop?.name || "Unknown";
    counts[name] = (counts[name] || 0) + 1;
  }

  const items = Object.entries(counts).map(([name, count], index) =>
    createElement("p", {}, [`${emoji[index % emoji.length]} ${name}: ${count}`])
  );

  return createElement("div", { class: "crop-distribution" }, [
    createElement("strong", {}, ["🗺️ Crop Distribution"]),
    ...items,
  ]) as HTMLElement;
}

// ─────────── Sort dropdown ───────────
export function createSortDropdown(onChange: (val: string) => void = () => {}): HTMLSelectElement {
  const opts: [string, string][] = [
    ["name", "Sort by Name"],
    ["price", "Sort by Price"],
    ["quantity", "Sort by Quantity"],
    ["age", "Sort by Harvest Age"],
  ];

  const select = createElement(
    "select",
    { class: "crop-sort-select" },
    opts.map(([value, label]) => createElement("option", { value }, [label]))
  ) as HTMLSelectElement;

  select.addEventListener("change", () => onChange(select.value));

  return select;
}

// ─────────── Crop list ───────────
export async function renderCrops(
  farm: Farm = {} as Farm,
  cropsContainer: HTMLElement | null,
  farmId: string | number,
  _mainCon: HTMLElement,
  editcon: HTMLElement,
  isLoggedIn: boolean,
  sortBy: SortCriterion = "name",
  isCreator: boolean = false,
  options: FarmRenderOptions = {}
): Promise<void> {
  if (!cropsContainer) {
    return;
  }

  cropsContainer.replaceChildren();

  if (!farm?.crops?.length) {
    cropsContainer.append(createElement("p", {}, ["No crops listed yet."]));
    return;
  }

  const sorted = sortCrops(farm.crops, sortBy);
  const fragment = document.createDocumentFragment();

  for (const crop of sorted) {
    const cardWrapper = createElement("div", {
      class: "crop-card-wrapper",
      "data-crop-id": String(crop?.cropid ?? ""),
    }) as HTMLElement;

    const card = createCropCard(
      crop,
      farm.name || "",
      farmId,
      editcon,
      isLoggedIn,
      isCreator,
      {
        ...options,
        onCropDeleted: async () => {
          cardWrapper.remove();
          if (!cropsContainer.querySelector(".crop-card-wrapper")) {
            cropsContainer.append(createElement("p", {}, ["No crops listed yet."]));
          }
          await options.onCropsChanged?.();
        },
      }
    );

    cardWrapper.append(card);
    fragment.append(cardWrapper);
  }

  cropsContainer.append(fragment);
}

// ─────────── Crop card ───────────
function createCropCard(
  crop: Crop,
  farmName: string,
  farmId: string | number,
  editcon: HTMLElement,
  isLoggedIn: boolean,
  isCreator: boolean,
  options: FarmRenderOptions & { onCropDeleted?: () => void | Promise<void> }
): HTMLElement {
  return renderFarmCropCard(
    crop,
    farmName,
    farmId,
    editcon,
    isLoggedIn,
    isCreator,
    createUserControls,
    (currentCrop, currentFarmId, currentEditcon) =>
      createCreatorControls(currentCrop, currentFarmId, currentEditcon, options)
  );
}

// ─────────── Creator controls ───────────
// ─────────── Creator controls ───────────
function createCreatorControls(
  crop: Crop,
  farmId: string | number,
  editcon: HTMLElement,
  options: FarmRenderOptions & { onCropDeleted?: () => void | Promise<void> } = {}
): HTMLElement[] {
  const resolveEditCrop =
    options.onEditCrop ??
    (
      window as unknown as {
        editCrop?: (farmId: string | number, crop: Crop, editcon: HTMLElement) => void;
      }
    ).editCrop;

  const openEditForm = (): void => {
    editcon.replaceChildren();

    const cropFormData: CropData = {
      name: crop.name,
      price: crop.price,
      discount: crop.discount,
      quantity: crop.quantity,
      unit: crop.unit,
      notes: crop.notes,
      harvestDate: crop.HarvestDate || crop.harvestDate,
      expiryDate: crop.expiryDate,
      featured: crop.featured,
      outOfStock: crop.outOfStock,
    };

    const form = createCommonCropForm({
      crop: cropFormData,
      isEdit: true,
      onSubmit: async (formData, submitBtn) => {
        submitBtn.disabled = true;

        const payload = {
          name: String(formData.get("name") ?? "").trim(),
          price: Number(formData.get("price")),
          discount: formData.get("discount") ? Number(formData.get("discount")) : 0,
          quantity: Number(formData.get("quantity")),
          unit: String(formData.get("unit") ?? "").trim(),
          notes: String(formData.get("notes") ?? "").trim(),
          harvestDate: String(formData.get("harvestDate") ?? "") || null,
          expiryDate: String(formData.get("expiryDate") ?? "") || null,
          featured: formData.get("featured") === "on" || formData.get("featured") === "true",
          outOfStock:
            formData.get("outOfStock") === "on" || formData.get("outOfStock") === "true",
        };

        try {
          await apiFetch(
            `/farms/farm/${encodeURIComponent(String(farmId))}/crops/${encodeURIComponent(String(crop.cropid))}`,
            "PUT",
            payload
          );
          Notify(`Updated crop "${payload.name || crop.name || "crop"}".`, {
            type: "success",
            dismissible: true,
          });
          editcon.replaceChildren();
          await options.onCropsChanged?.();
        } catch (error: unknown) {
          Notify(getErrorMessage(error, "Failed to update crop."), {
            type: "error",
            dismissible: true,
          });
          submitBtn.disabled = false;
        }
      },
    });

    editcon.append(form);
  };

  return [
    Button({
      title: "✏️ Edit",
      classes: "buttonx",
      events: {
        click: () => {
          if (typeof options.onEditCrop === "function") {
            editcon.replaceChildren();
            options.onEditCrop(farmId, crop, editcon);
            return;
          }

          // Prefer createCommonCropForm; fall back to legacy window.editCrop only if needed
          if (editcon) {
            openEditForm();
          } else if (typeof resolveEditCrop === "function") {
            resolveEditCrop(farmId, crop, editcon);
          }
        },
      },
    }),
    Button({
      title: "🎟️ Add Coupon",
      classes: "buttonx",
      events: {
        click: () => {
          const form = document.createElement("form") as HTMLFormElement;
          form.className = "crop-coupon-form";
          form.style.display = "grid";
          form.style.gap = "12px";

          const codeLabel = document.createElement("label");
          codeLabel.textContent = "Coupon code";
          const codeInput = document.createElement("input");
          codeInput.name = "code";
          codeInput.placeholder = "e.g. HARVEST10";
          codeInput.required = true;
          codeLabel.append(codeInput);

          const discountLabel = document.createElement("label");
          discountLabel.textContent = "Discount percentage";
          const discountInput = document.createElement("input");
          discountInput.name = "discount";
          discountInput.type = "number";
          discountInput.min = "1";
          discountInput.max = "100";
          discountInput.placeholder = "1 - 100";
          discountInput.required = true;
          discountLabel.append(discountInput);

          const expiryLabel = document.createElement("label");
          expiryLabel.textContent = "Expires at (optional)";
          const expiryInput = document.createElement("input");
          expiryInput.name = "expiresAt";
          expiryInput.type = "datetime-local";
          expiryLabel.append(expiryInput);

          const activeLabel = document.createElement("label");
          const activeInput = document.createElement("input");
          activeInput.name = "active";
          activeInput.type = "checkbox";
          activeInput.checked = true;
          activeLabel.append(activeInput, " Active");

          const submitButton = document.createElement("button");
          submitButton.type = "submit";
          submitButton.className = "buttonx primary";
          submitButton.textContent = "Create Coupon";

          form.append(codeLabel, discountLabel, expiryLabel, activeLabel, submitButton);

          let modalRef: ReturnType<typeof Modal> | null = null;
          form.addEventListener("submit", async (event: SubmitEvent) => {
            event.preventDefault();
            submitButton.disabled = true;

            let expiresAt: string | null = null;
            if (expiryInput.value) {
              const parsedExpiry = parseValidDate(expiryInput.value);
              if (!parsedExpiry) {
                Notify("Please enter a valid expiration date.", {
                  type: "error",
                  dismissible: true,
                });
                submitButton.disabled = false;
                return;
              }
              expiresAt = parsedExpiry.toISOString();
            }

            try {
              await apiFetch(
                `/farms/farm/${encodeURIComponent(String(farmId))}/crops/${encodeURIComponent(String(crop.cropid))}/coupon`,
                "POST",
                {
                  code: codeInput.value.trim(),
                  discount: Number(discountInput.value),
                  expiresAt,
                  active: activeInput.checked,
                }
              );
              Notify(`Coupon created for ${crop.name || "crop"}.`, {
                type: "success",
                dismissible: true,
              });
              modalRef?.close();
            } catch (error: unknown) {
              Notify(getErrorMessage(error, "Failed to create coupon"), {
                type: "error",
                dismissible: true,
              });
              submitButton.disabled = false;
            }
          });

          modalRef = Modal({
            title: `Add Coupon - ${crop.name || "Crop"}`,
            content: form,
            size: "small",
            closeOnOverlayClick: true,
          });
        },
      },
    }),
    Button({
      title: "🗑️ Delete",
      classes: "buttonx",
      events: {
        click: async () => {
          const ok = window.confirm?.(`Delete crop "${crop.name}"?`);
          if (!ok) {
            return;
          }

          try {
            const res = await apiFetch<{ success: boolean }>(
              `/farms/farm/${encodeURIComponent(String(farmId))}/crops/${encodeURIComponent(String(crop.cropid))}`,
              "DELETE"
            );

            if (res?.success) {
              editcon.replaceChildren(createElement("p", {}, ["❌ Crop deleted"]));
              Notify(`Deleted crop "${crop.name || "crop"}".`, {
                type: "success",
                dismissible: true,
              });
              await options.onCropDeleted?.();
            } else {
              Notify("Could not delete crop.", { type: "error", dismissible: true });
            }
          } catch (error: unknown) {
            Notify(getErrorMessage(error, "Failed to delete crop."), {
              type: "error",
              dismissible: true,
            });
          }
        },
      },
    }),
  ];
}

// ─────────── User controls ───────────
export function createUserControls(
  crop: Crop,
  _farmName: string,
  _farmId: string | number,
  _isLoggedIn: boolean
): HTMLElement[] {
  let quantity = 1;
  let isAddingToCart = false;

  const rawStock = Number(crop?.quantity ?? 0);
  const maxQty =
    Number.isFinite(rawStock) && rawStock > 0
      ? Math.min(Math.floor(rawStock), MAX_CART_QUANTITY)
      : 0;

  const display = createElement(
    "span",
    {
      class: "quantity-display",
      "aria-live": "polite",
      "aria-label": "Selected quantity",
    },
    [String(quantity)]
  ) as HTMLElement;

  const updateUI = (): void => {
    display.textContent = String(quantity);
    (decBtn as HTMLButtonElement).disabled = isAddingToCart || quantity <= 1;
    (incBtn as HTMLButtonElement).disabled = isAddingToCart || maxQty < 1 || quantity >= maxQty;
    (addBtn as HTMLButtonElement).disabled = isAddingToCart || maxQty < 1;
  };

  const incBtn = Button({
    title: "+",
    classes: "buttonx subtle",
    events: {
      click: (event: Event) => {
        event.stopPropagation();
        if (isAddingToCart) {
          return;
        }

        if (quantity < maxQty) {
          quantity += 1;
          updateUI();
        }
      },
    },
  });

  const decBtn = Button({
    title: "−",
    classes: "buttonx subtle",
    events: {
      click: (event: Event) => {
        event.stopPropagation();
        if (isAddingToCart) {
          return;
        }
        if (quantity > 1) {
          quantity -= 1;
          updateUI();
        }
      },
    },
  });

  const addBtn = Button({
    title: "Add-To-Cart",
    id: `a2c-crop-${String(crop?.cropid ?? "unknown")}`,
    classes: "buttonx a2c-crop-btn",
    events: {
      click: async (event: Event) => {
        event.stopPropagation();
        if (isAddingToCart || maxQty < 1) {
          return;
        }

        if (!isValidCartQuantity(quantity)) {
          console.error("Invalid cart quantity:", quantity);
          return;
        }

        if (quantity > maxQty) {
          quantity = maxQty;
          updateUI();
          return;
        }

        isAddingToCart = true;
        updateUI();

        try {
          const success = await addToCart({
            itemId: crop.cropid,
            itemType: "crop",
            quantity,
            isLoggedIn: Boolean(getState("token")),
            onCartUpdated: (response: unknown) => {
              console.debug("Crop added to cart:", response);
            },
          });

          if (!success) {
            return;
          }
        } catch (error) {
          console.error("Failed to add crop to cart:", error);
          Notify(getErrorMessage(error, "Failed to add crop to cart."), {
            type: "error",
            dismissible: true,
          });
        } finally {
          isAddingToCart = false;
          updateUI();
        }
      },
    },
  });

  updateUI();

  const quantityRow = createElement("div", { class: "quantity-control" }, [
    decBtn,
    display,
    incBtn,
  ]) as HTMLElement;

  return [createElement("label", {}, ["Quantity:"]) as HTMLElement, quantityRow, addBtn];
}

// ─────────── Sorting ───────────
function sortCrops(crops: Crop[] = [], sortBy: SortCriterion = "name"): Crop[] {
  return [...crops].sort((a, b) => {
    switch (sortBy) {
      case "price":
        return getFinalPrice(a) - getFinalPrice(b);
      case "quantity":
        return getNumericValue(b?.quantity) - getNumericValue(a?.quantity);
      case "age":
        return (
          getAgeInDays(b?.HarvestDate || b?.harvestDate) -
          getAgeInDays(a?.HarvestDate || a?.harvestDate)
        );
      case "name":
      default:
        return (a?.name || "").localeCompare(b?.name || "");
    }
  });
}