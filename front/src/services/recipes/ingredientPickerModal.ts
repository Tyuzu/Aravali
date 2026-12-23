import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import Modal from "../../components/ui/Modal.js";
import { fetchFarmItems, fetchFarmCategories } from "../products/api.js";
import Imagex from "../../components/base/Imagex.js";
import { resolveImagePath, EntityType, PictureType } from "../../utils/imagePaths.js";
import type { ModalResult } from "../../components/ui/Modal.js";
import type { Recipe } from "./types/recipe.js";

export type LinkedItemType = "product" | "crop";

export interface LinkedItemInfo {
  id: string | null;
  type: LinkedItemType | null;
}

export interface IngredientPickerSelection {
  id: string;
  type: LinkedItemType;
  label: string;
}

interface RecipePickerItem {
  cropid?: string | number;
  cropId?: string | number;
  productid?: string | number;
  productId?: string | number;
  id?: string | number;
  name?: string;
  category?: string;
  banner?: string;
  images?: string | string[];
  [key: string]: unknown;
}

interface CropCatalogueResponse {
  success?: boolean;
  crops?: RecipePickerItem[];
}

type RecipeIngredient = NonNullable<Recipe["ingredients"]>[number];

let ingredientPickerCounter = 0;

export function getLinkedItem(ing: RecipeIngredient): LinkedItemInfo {
  const raw = ing as unknown as Record<string, unknown>;
  const id =
    raw.itemId ??
    raw.itemid ??
    raw.productId ??
    raw.productid ??
    raw.cropId ??
    raw.cropid;

  if (id === undefined || id === null || String(id).trim() === "") {
    return { id: null, type: null };
  }

  const type: LinkedItemType =
    raw.type === "crop" || raw.cropId !== undefined || raw.cropid !== undefined
      ? "crop"
      : "product";

  return { id: String(id), type };
}

export async function openIngredientPickerModal(
  initialType: LinkedItemType | null,
  onSelect: (selection: IngredientPickerSelection) => void
): Promise<void> {
  const pickId = `ingredient-picker-${++ingredientPickerCounter}`;
  const itemTypeSelect = createElement("select", {
    id: `${pickId}-type`,
  }) as HTMLSelectElement;
  itemTypeSelect.appendChild(createElement("option", { value: "product" }, ["Products"]));
  itemTypeSelect.appendChild(createElement("option", { value: "crop" }, ["Crops"]));
  itemTypeSelect.value = initialType === "crop" ? "crop" : "product";

  const searchInput = createElement("input", {
    type: "search",
    placeholder: "Search products or crops...",
    id: `${pickId}-input`,
    autocomplete: "off",
  }) as HTMLInputElement;

  const categorySelect = createElement("select", {
    id: `${pickId}-category`,
  }) as HTMLSelectElement;

  const results = createElement("div", { class: "picker-results" });

  const populateCategories = async () => {
    categorySelect.replaceChildren(
      createElement("option", { value: "" }, ["All categories"])
    );
    categorySelect.value = "";
    const itemType = itemTypeSelect.value as LinkedItemType;

    try {
      if (itemType === "product") {
        const categories = await fetchFarmCategories("product");
        categories.forEach((category: string) =>
          categorySelect.appendChild(
            createElement("option", { value: category }, [category])
          )
        );
      } else {
        const { apiFetch } = await import("../../api/api.js");
        const response = await apiFetch<CropCatalogueResponse>("/crops/catalogue");
        const categories = Array.from(
          new Set(
            (response.crops || [])
              .map((crop) => String(crop.category || "").trim())
              .filter(Boolean)
          )
        );
        categories.forEach((category) =>
          categorySelect.appendChild(
            createElement("option", { value: category }, [category])
          )
        );
      }
    } catch (_) {
      // Keep the all-categories option available.
    }
  };

  await populateCategories();

  let typingTimer: number | undefined;
  let searchSeq = 0;
  let active = true;

  const modalRefHolder: { ref?: ModalResult<unknown> } = {};

  const doSearch = async () => {
    window.clearTimeout(typingTimer);
    typingTimer = window.setTimeout(async () => {
      const q = searchInput.value.trim();
      const cat = categorySelect.value || "";
      const itemType = itemTypeSelect.value as LinkedItemType;
      results.replaceChildren();

      if (!q && !cat && itemType === "product") {
        results.appendChild(
          createElement("p", {}, ["Type a search term or pick a category."])
        );
        return;
      }

      const seq = ++searchSeq;
      results.appendChild(createElement("p", {}, ["Searching..."]));

      try {
        let items: RecipePickerItem[] = [];

        if (itemType === "product") {
          const resp = await fetchFarmItems("product", {
            search: q,
            limit: 20,
            category: cat,
          });
          items = (resp.items || []) as unknown as RecipePickerItem[];
        } else {
          const { apiFetch } = await import("../../api/api.js");
          const params = new URLSearchParams();
          if (cat) {
            params.set("category", cat);
          }
          params.set("inStock", "true");
          const response = await apiFetch<CropCatalogueResponse>(
            `/crops${params.size ? `?${params.toString()}` : ""}`
          );
          items = (response.crops || [])
            .filter((crop) => {
              if (!q) {
                return true;
              }
              return String(crop.name || "")
                .toLowerCase()
                .includes(q.toLowerCase());
            })
            .slice(0, 20);
        }

        if (!active || seq !== searchSeq) {
          return;
        }
        results.replaceChildren();

        if (items.length === 0) {
          results.appendChild(
            createElement("p", {}, [
              itemType === "crop" ? "No crops found." : "No products found.",
            ])
          );
          return;
        }

        items.forEach((it) => {
          const itemId =
            itemType === "crop"
              ? it.cropid || it.cropId || it.id
              : it.productid || it.productId || it.id;
          const thumbSrc = resolveImagePath(
            itemType === "crop" ? EntityType.CROP : EntityType.PRODUCT,
            PictureType.THUMB,
            it.banner || (Array.isArray(it.images) ? it.images[0] : it.images)
          );
          const thumb = Imagex({
            src: thumbSrc,
            alt: it.name || "",
            classes: "picker-thumb",
          });
          const meta = createElement(
            "div",
            { class: "picker-meta" },
            [
              createElement("div", { class: "picker-name" }, [
                it.name || String(itemId || ""),
              ]),
              it.category
                ? createElement("div", { class: "picker-cat" }, [it.category])
                : null,
            ].filter(Boolean) as HTMLElement[]
          );
          const itemBtn = createElement(
            "button",
            { type: "button", class: "picker-item" },
            [thumb, meta]
          ) as HTMLButtonElement;
          itemBtn.addEventListener("click", (ev: Event) => {
            ev.preventDefault();
            if (!itemId) {
              return;
            }
            const idStr = String(itemId);
            onSelect({
              id: idStr,
              type: itemType,
              label: it.name || idStr,
            });
            cleanupAndClose();
          });
          results.appendChild(itemBtn);
        });
      } catch (_err) {
        if (!active || seq !== searchSeq) {
          return;
        }
        results.replaceChildren(createElement("p", {}, ["Search failed"]));
      }
    }, 250);
  };

  const onInput = () => doSearch();
  const onCategoryChange = () => doSearch();
  const onItemTypeChange = async () => {
    window.clearTimeout(typingTimer);
    searchSeq++;
    results.replaceChildren(createElement("p", {}, ["Loading..."]));
    await populateCategories();
    doSearch();
  };

  const cleanupAndClose = () => {
    active = false;
    window.clearTimeout(typingTimer);
    searchInput.removeEventListener("input", onInput);
    categorySelect.removeEventListener("change", onCategoryChange);
    itemTypeSelect.removeEventListener("change", onItemTypeChange);
    try {
      modalRefHolder.ref?.close();
    } catch (_error) {
      // The modal may already be closed by the framework.
    }
  };

  const modalRef = Modal({
    title: "Select Product or Crop",
    content: createElement("div", {}, [
      itemTypeSelect,
      searchInput,
      categorySelect,
      results,
    ]),
    size: "medium",
    actions: () =>
      Button({
        title: "Close",
        type: "button",
        events: { click: () => cleanupAndClose() },
      }),
  });
  modalRefHolder.ref = modalRef;

  searchInput.addEventListener("input", onInput);
  categorySelect.addEventListener("change", onCategoryChange);
  itemTypeSelect.addEventListener("change", onItemTypeChange);
}