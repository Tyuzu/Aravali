import { createElement } from "../../../components/createElement.js";
import { createFormGroup } from "../../../components/form/createFormGroupEnhanced";
import { cropCategoryMap } from "./cropCategories";

export type CropId = string | number;
export type CropUnit = "kg" | "liters" | "dozen" | "units" | (string & {});
export type CropDateValue = string | number | Date;

export interface CropData {
  cropid?: CropId;
  category?: string;
  name?: string;
  price?: number | string;
  discount?: number | string;
  quantity?: number | string;
  unit?: CropUnit;
  notes?: string;
  harvestDate?: CropDateValue;
  HarvestDate?: CropDateValue;
  expiryDate?: CropDateValue;
  banner?: string;
  featured?: boolean;
  outOfStock?: boolean;
}

export interface CreateCommonCropFormOptions {
  crop?: CropData;
  currentFarmName?: string;
  isEdit?: boolean;
  onSubmit: (formData: FormData, submitBtn: HTMLButtonElement) => void;
}

// Backwards-compatibility alias
export type CommonCropFormOptions = CreateCommonCropFormOptions;

// Helper type for category indexing
type CropCategoryKey = keyof typeof cropCategoryMap;

function toDateInputValue(value?: CropDateValue): string {
  if (value === undefined || value === null || value === "") {
    return "";
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.includes("T")) {
      return trimmed.split("T")[0] || "";
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().split("T")[0] || "";
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().split("T")[0] || "";
}

export function createCommonCropForm({
  crop = {},
  currentFarmName = "",
  isEdit = false,
  onSubmit,
}: CreateCommonCropFormOptions): HTMLFormElement {
  const form = createElement("form", {
    class: isEdit ? "crop-edit-form create-section" : "crop-create-form create-section",
  }) as HTMLFormElement;

  const h20 = createElement("h2", {}, [isEdit ? "Edit Crop" : "Create Crop"]);
  form.appendChild(h20);

  let preCategory = crop.category || "";
  if (!preCategory && crop.name) {
    for (const [cat, crops] of Object.entries(cropCategoryMap)) {
      const cropList = crops as readonly string[];
      if (cropList.includes(crop.name)) {
        preCategory = cat;
        break;
      }
    }
  }

  const categoryGroup = createFormGroup({
    label: "Category",
    type: "select",
    id: "crop-category",
    name: "category",
    required: true,
    placeholder: "Select Category",
    options: Object.keys(cropCategoryMap).map((c) => ({ value: c, label: c })),
    value: preCategory,
  });

  const cropGroup = createFormGroup({
    label: "Crop",
    type: "select",
    id: "crop-name",
    name: "name",
    required: true,
    placeholder: "Select Crop",
    options: [],
    value: crop.name || "",
  });

  const priceGroup = createFormGroup({
    label: "Price",
    type: "number",
    id: "crop-price",
    name: "price",
    placeholder: "price",
    value: crop.price ?? "",
    required: true,
    additionalProps: { step: "0.01" },
  });

  const discountGroup = createFormGroup({
    label: "Discount (%)",
    type: "number",
    id: "crop-discount",
    name: "discount",
    placeholder: "e.g. 10",
    value: crop.discount ?? "",
    additionalProps: { step: "0.01", min: "0", max: "100" },
  });

  const quantityGroup = createFormGroup({
    label: "Quantity",
    type: "number",
    id: "crop-quantity",
    name: "quantity",
    placeholder: "quantity",
    value: crop.quantity ?? "",
    required: true,
  });

  const unitGroup = createFormGroup({
    label: "Unit",
    type: "select",
    id: "crop-unit",
    name: "unit",
    required: true,
    options: ["kg", "liters", "dozen", "units"].map((u) => ({ value: u, label: u })),
    value: crop.unit || "",
  });

  const notesGroup = createFormGroup({
    label: "Notes",
    type: "textarea",
    id: "crop-notes",
    placeholder: "Notes",
    name: "notes",
    value: crop.notes || "",
  });

  const harvestValue = toDateInputValue(crop.harvestDate ?? crop.HarvestDate);
  const expiryValue = toDateInputValue(crop.expiryDate);

  const harvestGroup = createFormGroup({
    label: "Harvest Date",
    type: "date",
    id: "crop-harvest",
    name: "harvestDate",
    value: harvestValue,
  });

  const expiryGroup = createFormGroup({
    label: "Expiry Date",
    type: "date",
    id: "crop-expiry",
    name: "expiryDate",
    value: expiryValue,
  });

  const featuredGroup = createFormGroup({
    label: "Featured",
    type: "checkbox",
    id: "crop-featured",
    name: "featured",
    value: crop.featured || false,
  });

  const outOfStockGroup = createFormGroup({
    label: "Out of Stock",
    type: "checkbox",
    id: "crop-outofstock",
    name: "outOfStock",
    value: crop.outOfStock || false,
  });

  const fields: HTMLElement[] = [
    categoryGroup,
    cropGroup,
    priceGroup,
    discountGroup,
    quantityGroup,
    unitGroup,
    notesGroup,
    harvestGroup,
    expiryGroup,
    featuredGroup,
    outOfStockGroup,
  ];

  if (!isEdit && currentFarmName) {
    const farmInput = createElement("input", {
      type: "hidden",
      name: "farmName",
      value: currentFarmName,
    }) as HTMLElement;
    fields.push(farmInput);
  }

  fields.forEach((f) => form.appendChild(f));

  const errorMessage = createElement("p", {
    class: "form-error-message",
    role: "alert",
  }) as HTMLElement;
  errorMessage.style.display = "none";
  form.appendChild(errorMessage);

  // Submit button
  const submitBtn = createElement("button", { type: "submit" }, [
    isEdit ? "Save Changes" : "Add Crop",
  ]) as HTMLButtonElement;
  form.appendChild(submitBtn);

  // Dynamic crop population
  const categorySelect = categoryGroup.querySelector<HTMLSelectElement>("select");
  const cropSelect = cropGroup.querySelector<HTMLSelectElement>("select");

  function populateCrops(category: string): void {
    if (!cropSelect) {
      return;
    }

    cropSelect.replaceChildren();
    cropSelect.appendChild(createElement("option", { value: "" }, ["Select Crop"]));
    const crops = cropCategoryMap[category as CropCategoryKey] as readonly string[] | undefined;
    if (!crops) {
      cropSelect.disabled = true;
      return;
    }
    crops.forEach((c: string) => {
      const option = createElement("option", { value: c, selected: c === crop.name }, [c]);
      cropSelect.appendChild(option);
    });
    cropSelect.disabled = false;
  }

  if (categorySelect) {
    populateCrops(preCategory);
    categorySelect.addEventListener("change", (e: Event) => {
      const target = e.target as HTMLSelectElement;
      populateCrops(target.value);
    });
  }

  form.addEventListener("submit", (e: SubmitEvent) => {
    e.preventDefault();

    const harvestInput = harvestGroup.querySelector<HTMLInputElement>("input");
    const expiryInput = expiryGroup.querySelector<HTMLInputElement>("input");

    if (harvestInput?.value && expiryInput?.value) {
      const h = new Date(harvestInput.value);
      const x = new Date(expiryInput.value);
      if (h > x) {
        errorMessage.textContent = "❌ Expiry date must be after harvest date.";
        errorMessage.style.display = "block";
        return;
      }
    }

    errorMessage.textContent = "";
    errorMessage.style.display = "none";

    const formData = new FormData(form);
    onSubmit(formData, submitBtn);
  });

  return form;
}