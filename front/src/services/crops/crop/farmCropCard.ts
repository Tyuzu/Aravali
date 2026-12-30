import { createElement } from "../../../components/createElement.js";
import Button from "../../../components/base/Button.js";
import { displayCropCard } from "./displayCropCard.js";
import type { Crop, PriceHistory } from "../types.js";

function getAgeInDays(dateValue?: string | number | Date): number {
  if (dateValue === undefined || dateValue === null || dateValue === "") {
    return 0;
  }

  const d = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(d.getTime())) {
    return 0;
  }

  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

function getNumericValue(value: unknown): number {
  return typeof value === "number" && !Number.isNaN(value) ? value : 0;
}

function createPriceHistoryToggle(history: PriceHistory[]): HTMLElement {
  const block = createElement("pre", { class: "price-history hidden" }, [
    history.map((price) => `${price.date}: ₹${price.price}`).join("\n"),
  ]) as HTMLElement;

  const toggle = Button({
    title: "📈 Show Price History",
    classes: "buttonx price-history-toggle",
    events: {
      click: (e: Event) => {
        const isHidden = block.classList.toggle("hidden");
        const target = e.currentTarget as HTMLElement | null;
        if (target) {
          target.textContent = isHidden ? "📈 Show Price History" : "📉 Hide Price History";
        }
      },
    },
  });

  return createElement("div", { class: "price-history-wrapper" }, [toggle, block]) as HTMLElement;
}

export function renderFarmCropCard(
  crop: Crop,
  farmName: string,
  farmId: string | number,
  editcon: HTMLElement,
  isLoggedIn: boolean,
  isCreator: boolean,
  createUserControls: (
    crop: Crop,
    farmName: string,
    farmId: string | number,
    isLoggedIn: boolean
  ) => HTMLElement[],
  createCreatorControls: (
    crop: Crop,
    farmId: string | number,
    editcon: HTMLElement
  ) => HTMLElement[]
): HTMLElement {
  const quantity = Number(crop?.quantity ?? 0);
  const unit = crop?.unit || "unit";
  const harvestDate = crop?.HarvestDate || crop?.harvestDate;
  const harvestAge = harvestDate ? `${getAgeInDays(harvestDate)}d ago` : "Unknown";

  const badges: HTMLElement[] = [
    createElement(
      "span",
      { class: `badge ${quantity > 0 ? "badge-available" : "badge-out-of-stock"}` },
      [quantity > 0 ? "✅ Available" : "❌ Out of Stock"]
    ) as HTMLElement,
  ];

  if (crop?.expiryDate) {
    const daysUntilExpiry = -getAgeInDays(crop.expiryDate);

    if (daysUntilExpiry <= 0) {
      badges.push(
        createElement("span", { class: "badge badge-expired" }, ["⚠️ Expired"]) as HTMLElement
      );
    } else if (daysUntilExpiry <= 2) {
      badges.push(
        createElement("span", { class: "badge badge-warning" }, [
          `⚠️ Expires in ${daysUntilExpiry}d`,
        ]) as HTMLElement
      );
    }
  }

  const originalVal = getNumericValue(crop?.price);
  const discountVal = getNumericValue(crop?.discount);
  const controls = isCreator
    ? createCreatorControls(crop, farmId, editcon)
    : createUserControls(crop, farmName, farmId, isLoggedIn);

  const card = displayCropCard({
    name: crop?.name || "Crop",
    price: originalVal,
    unit,
    quantity,
    banner: crop?.banner,
    discount: discountVal,
    farmName,
    cropid: crop?.cropid,
    farmid: farmId,
  });

  const image = card.querySelector<HTMLElement>(".crop-card-image");
  const title = card.querySelector<HTMLElement>(".crop-card-title");
  const price = card.querySelector<HTMLElement>(".crop-card-price");
  const discount = card.querySelector<HTMLElement>(".crop-card-discount");
  const detailsButton = card.querySelector<HTMLElement>(".crop-card-btn");

  const summaryHeading = createElement("div", { class: "farm-crop-heading" }, [
    title ?? createElement("h4", { class: "crop-card-title" }, [crop?.name || "Crop"]),
    crop?.category
      ? createElement("span", { class: "badge badge-category" }, [crop.category])
      : null,
  ].filter((child): child is HTMLElement => child !== null));

  const summary = createElement("div", { class: "farm-crop-summary" }, [
    summaryHeading,
    createElement("div", { class: "farm-crop-pricing" }, [
      price ?? createElement("p", { class: "crop-card-price" }, ["Price unavailable"]),
      discount,
    ].filter((child): child is HTMLElement => child !== null)),
    detailsButton,
  ].filter((child): child is HTMLElement => child !== null));

  card.replaceChildren(...[image, summary].filter((child): child is HTMLElement => child !== null));

  const body = createElement("div", { class: "crop-card-body" }, [
    // Badges row: Availability + Expiry
    createElement("div", { class: "crop-badges" }, badges),

    // Metadata grid: Stock + Harvest age
    createElement("div", { class: "crop-meta-grid" }, [
      createElement("div", { class: "crop-meta-item" }, [
        createElement("span", { class: "crop-meta-label" }, ["📦 Stock"]),
        createElement("span", { class: "crop-meta-value" }, [`${quantity} ${unit}`]),
      ]),
      createElement("div", { class: "crop-meta-item" }, [
        createElement("span", { class: "crop-meta-label" }, ["🕓 Harvested"]),
        createElement("span", { class: "crop-meta-value" }, [harvestAge]),
      ]),
    ]),

    // Optional price history
    crop?.history && crop.history.length > 1 ? createPriceHistoryToggle(crop.history) : null,

    // Controls / Actions footer
    controls.length > 0
      ? createElement(
          "div",
          { class: "crop-card-actions" },
          controls.flat().filter((child): child is HTMLElement => child !== null)
        )
      : null,
  ].filter((child): child is HTMLElement => child !== null));

  card.append(body);
  return card;
}

export default renderFarmCropCard;