import Imagex from "../../../components/base/Imagex.js";
import { createElement } from "../../../components/createElement.js";
import Button from "../../../components/base/Button.js";
import { navigate } from "../../../routes/navigate.js";
import { resolveImagePath, EntityType, PictureType } from "../../../utils/imagePaths.js";

export interface CropCardData {
    name: string;
    price?: number;
    unit?: string;
    quantity?: number;
    banner?: string;
    discount?: number;
    farmName?: string;
    cropid?: string | number;
    farmid?: string | number;
}

function normalizeDiscount(discount: number): number {
    return discount > 100 ? discount / 100 : discount;
}

/**
 * Shared crop card used across crop and farm views.
 * Keep this as the single source of truth to avoid duplicate card implementations.
 */
export function displayCropCard(crop: CropCardData): HTMLElement {
    const card = createElement("div", { class: "crop-card" }) as HTMLElement;

    if (crop.banner) {
        const imageSrc = resolveImagePath(EntityType.CROP, PictureType.BANNER, crop.banner);
        const cropImg = Imagex({
            src: imageSrc,
            alt: crop.name || "Crop Image",
            classes: "crop-card-image",
            loading: "lazy"
        }) as HTMLElement;

        card.appendChild(cropImg);
    }

    const discountPercent = Number(crop.discount || 0);
    const normalizedDiscount = normalizeDiscount(discountPercent);
    const hasDiscount = normalizedDiscount > 0;
    const basePrice = Number(crop.price || 0);
    const discountedPrice = hasDiscount
        ? Number((basePrice * (1 - normalizedDiscount / 100)).toFixed(2))
        : basePrice;

    const cropId = crop.cropid != null ? String(crop.cropid) : "";

    const openCropDetails = async (e?: Event): Promise<void> => {
        e?.stopPropagation();
        if (!cropId) {return;}

        await navigate(`/crop/${encodeURIComponent(cropId)}`);
    };

    if (cropId) {
        card.dataset.cropId = cropId;
        card.classList.add("crop-card--interactive");
        card.style.cursor = "pointer";

        card.addEventListener("click", (e: Event) => {
            const target = e.target;
            if (target instanceof Element) {
                if (target.closest("button, a, input, select, textarea, [role='button']")) {
                    return;
                }
            }
            void openCropDetails(e);
        });
    }

    const elements: (HTMLElement | null)[] = [
        createElement("h4", { class: "crop-card-title" }, [crop.name || "Unnamed Crop"]),
        createElement("p", { class: "crop-card-price" }, [
            `💰 ₹${discountedPrice.toLocaleString("en-IN")} per ${crop.unit || "unit"}`
        ]),
        hasDiscount
            ? createElement(
                  "p",
                  { class: "crop-card-discount", style: { color: "#e53935", fontWeight: "bold" } },
                  [`${normalizedDiscount}% OFF`]
              )
            : null,
        createElement("p", { class: "crop-card-stock" }, [`📦 In Stock: ${crop.quantity ?? 0}`]),
        createElement("p", { class: "crop-card-farm" }, [`👨‍🌾 Farm: ${crop.farmName || "Unknown"}`]),
        cropId
            ? Button({
                  title: "View Details",
                  id: `crop-details-${cropId}`,
                  "aria-label": `View details for ${crop.name || "crop"}`,
                  type: "button",
                  classes: "buttonx primary crop-card-btn",
                  events: {
                      click: (e: Event) => {
                          void openCropDetails(e);
                      }
                  }
              })
            : null
    ];

    card.append(...(elements.filter((el): el is HTMLElement => Boolean(el))));
    return card;
}

export default displayCropCard;