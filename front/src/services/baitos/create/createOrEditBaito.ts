// createOrEditBaito.ts

import { createElement } from "../../../components/createElement.js";
import { navigate } from "../../../routes/navigate";
import { updateBaito, createBaito } from "../api.js";
import { createFormGroup } from "../../../components/form/createFormGroupEnhanced";
import Notify from "../../../components/ui/Notify";

// ---------------------------------
// INTERFACES & TYPES
// ---------------------------------

interface CategoryMap {
  [key: string]: string[];
}

interface BaitoData {
  baitoid?: string | number;
  category?: string;
  subcategory?: string;
  title?: string;
  workHours?: string;
  lastdate?: string | number | Date;
  duration?: string;
  description?: string;
  requirements?: string;
  tags?: string[];
  location?: string;
  wage?: string | number;
  benefits?: string;
  phone?: string;
  email?: string;
  [key: string]: unknown;
}

export interface CreateOrEditBaitoOptions {
  mode?: "create" | "edit";
  baito?: BaitoData;
  isLoggedIn?: boolean;
  contentContainer?: HTMLElement | null;
}

interface ValidationResult {
  fd: FormData;
  requiredFields: {
    title: string;
    workHours: string;
    description: string;
    requirements: string;
    location: string;
    wage: FormDataEntryValue | null;
    phone: string;
    category: FormDataEntryValue | null;
    subcategory: FormDataEntryValue | null;
    [key: string]: unknown;
  };
}

// --- Category Data ---
const categoryMap: CategoryMap = {
  Food: ["Waiter", "Cook", "Delivery", "Cleaning", "Dishwasher", "Barista"],
  Health: ["Reception", "Cleaner", "Helper", "Caregiver", "Nurse Assistant"],
  Retail: ["Cashier", "Stock", "Floor Staff", "Merchandiser"],
  Hospitality: ["Housekeeping", "Front Desk", "Server", "Bartender", "Event Staff"],
  Office: ["Clerical", "Data Entry", "Receptionist", "Assistant"],
  Education: ["Tutor", "Teaching Assistant", "Language Teacher", "Childcare"],
  Logistics: ["Warehouse", "Delivery", "Driver", "Mover"],
  IT: ["Support", "Testing", "Junior Developer", "Web Admin"],
  Creative: ["Designer", "Photographer", "Editor", "Content Creator"],
  Construction: ["Laborer", "Helper", "Carpenter", "Painter"],
  Other: ["Manual Labor", "Seasonal Work", "Event Help", "Miscellaneous"],
};

// --- Utility: build select options ---
function populateSelect(
  select: HTMLSelectElement,
  options: string[],
  selectedValue: string = ""
): void {
  select.replaceChildren();
  const placeholder = createElement(
    "option",
    { value: "", disabled: true, selected: !selectedValue },
    ["Select role type"]
  ) as HTMLOptionElement;
  select.appendChild(placeholder);
  options.forEach((opt) => {
    const isSelected = opt === selectedValue;
    const o = createElement("option", { value: opt, ...(isSelected && { selected: true }) }, [
      opt,
    ]) as HTMLOptionElement;
    select.appendChild(o);
  });
  select.value = selectedValue || "";
}

function formatDateInputValue(value: unknown): string {
  if (!value) {
    return "";
  }
  const date =
    value instanceof Date
      ? value
      : typeof value === "string" || typeof value === "number"
        ? new Date(value)
        : new Date(0);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().split("T")[0];
}

function createFieldHint(text: string): HTMLElement {
  return createElement("small", { class: "baito-field-hint" }, [text]);
}

function createWorkingHoursGroup(value: string = ""): HTMLDivElement {
  const group = createElement("div", { class: "form-group baito-working-hours" });
  const label = createElement("label", { for: "baito-workinghours-start" }, ["Working Hours"]);
  label.appendChild(createElement("span", { class: "form-required" }, ["*"]));

  const range = createElement("div", { class: "baito-time-range" });
  const match = value.match(/^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/);
  const normalizeTime = (time: string | undefined) =>
    time ? `${time.split(":")[0].padStart(2, "0")}:${time.split(":")[1]}` : "";
  const start = createElement("input", {
    type: "time",
    id: "baito-workinghours-start",
    required: true,
    "aria-label": "Shift start time",
    value: normalizeTime(match?.[1]),
  }) as HTMLInputElement;
  const separator = createElement("span", { "aria-hidden": "true" }, ["to"]);
  const end = createElement("input", {
    type: "time",
    id: "baito-workinghours-end",
    required: true,
    "aria-label": "Shift end time",
    value: normalizeTime(match?.[2]),
  }) as HTMLInputElement;
  const combined = createElement("input", {
    type: "hidden",
    id: "baito-workinghours",
    name: "baito-workinghours",
  }) as HTMLInputElement;

  const syncHours = () => {
    combined.value = start.value && end.value ? `${start.value}-${end.value}` : "";
  };
  start.addEventListener("input", syncHours);
  start.addEventListener("change", syncHours);
  end.addEventListener("input", syncHours);
  end.addEventListener("change", syncHours);
  syncHours();
  range.append(start, separator, end);
  group.append(label, range, combined, createFieldHint("Choose the daily shift start and end times."));
  return group;
}

function parseDuration(value: string = ""): { amount: string; unit: string } {
  const match = value.match(/^\s*(\d+(?:\.\d+)?)\s*(days?|weeks?|months?)\s*$/i);
  if (!match) {
    return { amount: "", unit: "days" };
  }
  const unit = match[2].toLowerCase().replace(/s$/, "");
  return { amount: match[1], unit: `${unit}s` };
}

function createDurationGroup(value: string = ""): HTMLDivElement {
  const { amount, unit } = parseDuration(value);
  const group = createFormGroup({
    label: "Job Duration",
    type: "number",
    id: "baito-duration-amount",
    name: "baito-duration-amount",
    value: amount,
    placeholder: "e.g. 2",
    additionalProps: { min: 0.1, step: 0.1 },
    additionalNodes: [createFieldHint("Enter a positive number and select days, weeks, or months.")],
  });
  const amountInput = group.querySelector<HTMLInputElement>("#baito-duration-amount");
  const units = createElement("select", {
    id: "baito-duration-unit",
    "aria-label": "Duration unit",
  }) as HTMLSelectElement;
  ["days", "weeks", "months"].forEach((optionValue) => {
    units.appendChild(createElement("option", { value: optionValue }, [optionValue]));
  });
  units.value = unit;

  const originalDuration = createElement("input", {
    type: "hidden",
    id: "baito-duration",
    name: "baito-duration",
    value,
  }) as HTMLInputElement;
  const syncDuration = () => {
    const enteredAmount = amountInput?.value.trim() || "";
    originalDuration.value = enteredAmount ? `${enteredAmount} ${units.value}` : "";
  };
  amountInput?.addEventListener("input", syncDuration);
  amountInput?.addEventListener("change", syncDuration);
  units.addEventListener("change", syncDuration);
  amountInput?.insertAdjacentElement("afterend", units);
  group.appendChild(originalDuration);
  return group;
}

// --- Create all form groups ---
function buildForm(baito: BaitoData) {
  const form = createElement("form", {
    enctype: "multipart/form-data",
    class: "baito-form",
  }) as HTMLFormElement;

  // Category + subcategory (Note: added 'name' property for FormData extraction)
  const categoryGroup = createFormGroup({
    label: "Job Category",
    type: "select",
    id: "category-main",
    name: "category-main",
    required: true,
    placeholder: "Select category",
    options: Object.keys(categoryMap).map((k) => ({ value: k, label: k })),
    value: baito.category || "",
  });

  const subcategoryGroup = createFormGroup({
    label: "Role Type",
    type: "select",
    id: "category-sub",
    name: "category-sub",
    required: true,
    placeholder: "Select role type",
    options: [],
    value: baito.subcategory || "",
  });

  form.append(categoryGroup, subcategoryGroup);

  // Define character counter elements with fallback defaults
  const descLength = baito.description ? baito.description.length : 0;
  const reqLength = baito.requirements ? baito.requirements.length : 0;

  const descriptionCounter = createElement("small", { class: "char-count" }, [
    `${descLength} characters`,
  ]) as HTMLElement;
  const reqCounter = createElement("small", { class: "char-count" }, [
    `${reqLength} characters`,
  ]) as HTMLElement;

  // Fields definition (Added 'name' tags matching your payload logic)
  const fields = [
    {
      label: "Job Title",
      type: "text",
      id: "baito-title",
      name: "baito-title",
      required: true,
      value: baito.title || "",
      placeholder: "Enter job title",
    },
    {
      label: "Application Deadline",
      type: "date",
      id: "baito-lastdate",
      name: "baito-lastdate",
      value: formatDateInputValue(baito.lastdate),
      placeholder: "Select deadline",
    },
    {
      label: "Description",
      type: "textarea",
      id: "baito-description",
      name: "baito-description",
      required: true,
      value: baito.description || "",
      placeholder: "Describe the day-to-day tasks, responsibilities, and what a typical shift involves.",
      additionalNodes: [
        createFieldHint("Explain the work clearly so applicants understand what they will do."),
        descriptionCounter,
      ],
    },
    {
      label: "Requirements",
      type: "textarea",
      id: "baito-requirements",
      name: "baito-requirements",
      required: true,
      value: baito.requirements || "",
      placeholder: "List required skills, experience, qualifications, availability, or documents.",
      additionalNodes: [
        createFieldHint("Separate each requirement with a new line; mention which items are essential."),
        reqCounter,
      ],
    },
    {
      label: "Tags (comma separated)",
      type: "text",
      id: "baito-tags",
      name: "baito-tags",
      value: (baito.tags || []).join(", "),
      placeholder: "e.g. part-time, weekend",
    },
    {
      label: "Location",
      type: "text",
      id: "baito-location",
      name: "baito-location",
      required: true,
      value: baito.location || "",
      placeholder: "Enter location",
    },
    {
      label: "Wage per Hour",
      type: "number",
      id: "baito-wage",
      name: "baito-wage",
      required: true,
      value: baito.wage || "",
      additionalProps: { min: 0.01, step: "0.01", max: 1000000 },
      placeholder: "e.g. 150.00",
      additionalNodes: [createFieldHint("Enter the pay amount per hour in your local currency.")],
    },
    {
      label: "Benefits",
      type: "text",
      id: "baito-benefits",
      name: "baito-benefits",
      value: baito.benefits || "",
      placeholder: "e.g. Free meals, transport allowance",
    },
    {
      label: "Phone Number",
      type: "tel",
      id: "baito-phone",
      name: "baito-phone",
      required: true,
      value: baito.phone || "",
      placeholder: "Enter phone number",
      additionalProps: { inputmode: "tel", pattern: "[+0-9 ()-]{7,20}" },
    },
    {
      label: "Email",
      type: "email",
      id: "baito-email",
      name: "baito-email",
      value: baito.email || "",
      placeholder: "Enter email address",
    },
  ];

  fields.forEach((f) => {
    if (f.id === "baito-lastdate") {
      form.appendChild(createWorkingHoursGroup(baito.workHours || ""));
    }
    form.appendChild(createFormGroup(f));
    if (f.id === "baito-lastdate") {
      form.appendChild(createDurationGroup(baito.duration || ""));
    }
  });
  return { form, descriptionCounter, reqCounter };
}

// --- Validation ---
function validateForm(form: HTMLFormElement): ValidationResult | null {
  const fd = new FormData(form);

  const requiredFields = {
    title: fd.get("baito-title")?.toString().trim() || "",
    workHours: fd.get("baito-workinghours")?.toString().trim() || "",
    description: fd.get("baito-description")?.toString().trim() || "",
    requirements: fd.get("baito-requirements")?.toString().trim() || "",
    location: fd.get("baito-location")?.toString().trim() || "",
    wage: fd.get("baito-wage"),
    phone: fd.get("baito-phone")?.toString().trim() || "",
    category: fd.get("category-main"),
    subcategory: fd.get("category-sub"),
  };

  // Visual error indicator clean up
  form
    .querySelectorAll(".form-group-error")
    .forEach((el) => el.classList.remove("form-group-error"));

  let hasError = false;
  Object.entries(requiredFields).forEach(([key, val]) => {
    if (!val) {
      hasError = true;
      // Match back to correct ID to highlight errors
      let targetId = `baito-${key.toLowerCase()}`;
      if (key === "workHours") {
        targetId = "baito-workinghours";
      }
      if (key === "category") {
        targetId = "category-main";
      }
      if (key === "subcategory") {
        targetId = "category-sub";
      }

      const inputEl = form.querySelector(`#${targetId}`);
      if (inputEl) {
        inputEl.closest(".form-group")?.classList.add("form-group-error");
      }
    }
  });

  if (hasError) {
    Notify("Please fill in all required fields.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    return null;
  }

  const deadline = fd.get("baito-lastdate")?.toString().trim();
  const duration = fd.get("baito-duration")?.toString().trim();
  if (!deadline && !duration) {
    Notify("Please enter either an application deadline or a job duration.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    return null;
  }
  if (
    requiredFields.wage !== null &&
    (!Number.isFinite(Number(requiredFields.wage)) || Number(requiredFields.wage) <= 0)
  ) {
    Notify("Wage must be greater than 0.", { type: "warning", duration: 3000, dismissible: true });
    return null;
  }
  if (duration && !/^\d+(?:\.\d+)?\s+(?:days|weeks|months)$/.test(duration)) {
    Notify("Enter a valid job duration using a number and unit.", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    return null;
  }
  return { fd, requiredFields };
}

// --- Payload builder ---
function buildPayload(fd: FormData, requiredFields: Record<string, unknown>): FormData {
  const payload = new FormData();
  Object.entries(requiredFields).forEach(([k, v]) => {
    if (v !== null && v !== undefined) {
      payload.append(k, String(v));
    }
  });

  const optionalFields = [
    { payloadKey: "tags", fdKey: "baito-tags" },
    { payloadKey: "benefits", fdKey: "baito-benefits" },
    { payloadKey: "email", fdKey: "baito-email" },
    { payloadKey: "lastDateToApply", fdKey: "baito-lastdate" },
    { payloadKey: "duration", fdKey: "baito-duration" },
  ];

  optionalFields.forEach(({ payloadKey, fdKey }) => {
    const value = fd.get(fdKey)?.toString().trim();
    if (value) {
      payload.append(payloadKey, value);
    }
  });

  return payload;
}

// --- Main function ---
export async function createOrEditBaito({
  mode = "create",
  baito = {},
  isLoggedIn = false,
  contentContainer = null,
}: CreateOrEditBaitoOptions): Promise<void> {
  const container = contentContainer || document.querySelector("#content");
  if (!container) {
    return;
  }
  container.replaceChildren();

  if (mode === "create" && !isLoggedIn) {
    Notify("You must be logged in to post a job (baito).", {
      type: "warning",
      duration: 3000,
      dismissible: true,
    });
    navigate("/login");
    return;
  }

  const section = createElement("div", { class: "create-section baito-create-section" }) as HTMLElement;
  container.appendChild(section);

  const { form, descriptionCounter, reqCounter } = buildForm(baito);

  // --- Subcategory init ---
  const subSelect = form.querySelector("#category-sub") as HTMLSelectElement;
  if (baito.category && categoryMap[baito.category] && subSelect) {
    populateSelect(subSelect, categoryMap[baito.category], baito.subcategory);
  }

  // --- Event bindings ---
  const mainCategorySelect = form.querySelector("#category-main");
  if (mainCategorySelect && subSelect) {
    mainCategorySelect.addEventListener("change", (e: Event) => {
      const target = e.target as HTMLSelectElement;
      populateSelect(subSelect, categoryMap[target.value] || []);
    });
  }

  const descInput = form.querySelector("#baito-description");
  if (descInput) {
    descInput.addEventListener("input", (e: Event) => {
      const target = e.target as HTMLTextAreaElement;
      descriptionCounter.textContent = `${target.value.length} characters`;
    });
  }

  const reqInput = form.querySelector("#baito-requirements");
  if (reqInput) {
    reqInput.addEventListener("input", (e: Event) => {
      const target = e.target as HTMLTextAreaElement;
      reqCounter.textContent = `${target.value.length} characters`;
    });
  }

  // --- Submit ---
  const submitBtn = createElement(
    "button",
    { type: "submit", class: "btn btn-primary btn-submit" },
    [mode === "edit" ? "Update Baito" : "Create Baito"]
  ) as HTMLButtonElement;

  form.addEventListener("submit", async (e: Event) => {
    e.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    submitBtn.disabled = true;

    const result = validateForm(form);
    if (!result) {
      submitBtn.disabled = false;
      return;
    }

    const { fd, requiredFields } = result;
    const payload = buildPayload(fd, requiredFields);

    try {
      if (mode === "edit") {
        Notify("Updating baito...", { type: "info", duration: 3000, dismissible: true });
        await updateBaito(baito.baitoid as string | number, payload);
        Notify("Baito updated successfully!", {
          type: "success",
          duration: 3000,
          dismissible: true,
        });
        navigate(`/baito/${baito.baitoid}`);
      } else {
        Notify("Creating baito...", { type: "info", duration: 3000, dismissible: true });
        const res = (await createBaito(payload)) as { baitoid?: string | number };
        Notify("Baito created successfully!", {
          type: "success",
          duration: 3000,
          dismissible: true,
        });
        if (res?.baitoid) {
          navigate(`/baito/${res.baitoid}`);
        }
      }
    } catch (err: unknown) {
      Notify(`Error: ${err instanceof Error ? err.message : "Failed to save baito."}`, {
        type: "error",
        duration: 3000,
        dismissible: true,
      });
    } finally {
      submitBtn.disabled = false;
    }
  });

  form.appendChild(submitBtn);
  section.append(
    createElement("h2", { class: "form-title" }, [mode === "edit" ? "Edit Baito" : "Create Baito"]),
    form
  );
}
