import "../../../css/form.css";
import "../../../css/formsNew.css";
import { createElement } from "../createElement.js";
import { FormGroupConfig, AvailabilityValue, DayState, CustomInputElement } from "./formTypes.js";

export function createFormGroupWithValidation({
  type = "text",
  id = "",
  name = "",
  label = "",
  value = "",
  placeholder = "",
  required = false,
  accept = "",
  options = [],
  multiple = false,
  validator = null,
  validationTrigger = "blur",
  additionalProps = {},
  additionalNodes = [],
  onValidationChange = null,
}: FormGroupConfig = {}): HTMLDivElement {
  const group = createElement("div", { class: "form-group" });
  const inputName = name || id || "";
  let inputElement: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

  // --- 1. Create Label ---
  if (label) {
    const labelAttrs = id ? { for: id } : {};
    const labelElement = createElement("label", labelAttrs, [label]);

    if (required) {
      labelElement.appendChild(createElement("span", { class: "form-required" }, ["*"]));
    }
    group.appendChild(labelElement);
  }

  // --- 2. Create Input Elements ---
  switch (type) {
    case "textarea": {
      const textarea = createElement("textarea", {
        id: id || undefined,
        name: inputName || undefined,
        placeholder: placeholder || "",
      });
      if (value !== undefined && value !== null) {
        textarea.value = String(value);
      }
      inputElement = textarea;
      break;
    }

    case "select":
    case "multiselect": {
      const select = createElement("select", {
        id: id || undefined,
        name: inputName || undefined,
      });
      if (type === "multiselect" || multiple) {
        select.multiple = true;
      }

      if (placeholder) {
        select.appendChild(
          createElement(
            "option",
            {
              value: "",
              disabled: true,
              selected: !value,
            },
            [placeholder]
          )
        );
      }

      const targetValues = new Set(
        Array.isArray(value)
          ? value.map((v) => String(v).toLowerCase())
          : [String(value).toLowerCase()]
      );

      options.forEach((opt) => {
        const { value: optValue, label: optLabel } =
          typeof opt === "string" ? { value: opt, label: opt } : opt;

        const optionAttrs: Record<string, unknown> = { value: optValue };
        if (optValue === "" && !placeholder) {
          // Fixed with bracket notation 👇
          optionAttrs["disabled"] = true;
        }

        const option = createElement("option", optionAttrs, [optLabel]);

        if (targetValues.has(String(optValue).toLowerCase())) {
          option.selected = true;
        }

        select.appendChild(option);
      });
      inputElement = select;
      break;
    }

    case "number": {
      inputElement = createElement("input", {
        type: "number",
        id: id || "",
        name: inputName || "",
        placeholder: placeholder || "",
        value: value !== null && value !== undefined && value !== "" ? Number(value) : "",
      });
      break;
    }

    case "file": {
      const fileInput = createElement("input", {
        type: "file",
        id: id || undefined,
        name: inputName || undefined,
        accept: accept || undefined,
      });
      if (multiple) {
        fileInput.multiple = true;
      }
      inputElement = fileInput;
      break;
    }

    case "availability": {
      const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

      const availability =
        typeof value === "object" && value !== null ? (value as AvailabilityValue) : {};

      const wrapper = createElement("div", {
        class: "availability-picker",
      });

      const hiddenInput = createElement("input", {
        type: "hidden",
        id: id || undefined,
        name: inputName || undefined,
      });

      const state: Record<string, DayState> = {};

      const updateValue = () => {
        hiddenInput.value = JSON.stringify(state);
        hiddenInput.dispatchEvent(new Event("change", { bubbles: true }));
      };
      days.forEach((day) => {
        const key = day.toLowerCase();

        // 1. Ensure a default object exists first to satisfy TypeScript
        state[key] = {
          enabled: availability[key]?.enabled || false,
          from: availability[key]?.from || "09:00",
          to: availability[key]?.to || "17:00",
        };

        // 2. Grab a safe local reference so TypeScript knows it's defined
        const dayState = state[key]!;

        const row = createElement("div", {
          class: "availability-row",
        });

        const checkbox = createElement("input", {
          type: "checkbox",
        });
        checkbox.checked = dayState.enabled;

        const dayLabel = createElement(
          "span",
          {
            class: "availability-day",
          },
          [day]
        );

        const fromInput = createElement("input", {
          type: "time",
          value: dayState.from,
        });

        const toInput = createElement("input", {
          type: "time",
          value: dayState.to,
        });

        fromInput.disabled = !checkbox.checked;
        toInput.disabled = !checkbox.checked;

        checkbox.addEventListener("change", () => {
          dayState.enabled = checkbox.checked;

          fromInput.disabled = !checkbox.checked;
          toInput.disabled = !checkbox.checked;

          updateValue();
        });

        fromInput.addEventListener("input", () => {
          dayState.from = fromInput.value;
          updateValue();
        });

        toInput.addEventListener("input", () => {
          dayState.to = toInput.value;
          updateValue();
        });

        row.append(checkbox, dayLabel, fromInput, createElement("span", {}, ["–"]), toInput);

        wrapper.appendChild(row);
      });

      updateValue();

      wrapper.appendChild(hiddenInput);

      inputElement = hiddenInput;
      group.appendChild(wrapper);

      break;
    }

    default: {
      const defaultInput = createElement("input", {
        type,
        id: id || undefined,
        name: inputName || undefined,
        placeholder: placeholder || "",
        value: value !== null && value !== undefined ? String(value) : "",
      });
      if (accept) {
        defaultInput.accept = accept;
      }
      if (type === "file" && multiple) {
        defaultInput.multiple = true;
      }
      inputElement = defaultInput;
      break;
    }
  }

  if (required) {
    inputElement.required = true;
  }

  // Apply extra dynamic attribute updates safely
  Object.entries(additionalProps).forEach(([key, val]) => {
    try {
      if (key in inputElement) {
        (inputElement as unknown as Record<string, unknown>)[key] = val;
      } else {
        inputElement.setAttribute(key, String(val));
      }
    } catch {
      inputElement.setAttribute(key, String(val));
    }
  });

  // Add useful mobile/semantic constraints without relying on page-specific code.
  if (!inputElement.hasAttribute("inputmode")) {
    if (type === "number") {
      inputElement.setAttribute("inputmode", "decimal");
    } else if (type === "tel") {
      inputElement.setAttribute("inputmode", "tel");
    } else if (type === "email") {
      inputElement.setAttribute("inputmode", "email");
    } else if (type === "url") {
      inputElement.setAttribute("inputmode", "url");
    }
  }

  // --- 3. Error Elements & States ---
  const errorElement = createElement("div", {
    class: "form-error",
    id: id ? `${id}-error` : undefined,
    role: "alert",
    "aria-live": "polite",
    style: "display: none; color: #d32f2f; font-size: 0.875rem; margin-top: 0.25rem;",
  });

  if (id) {
    inputElement.setAttribute("aria-describedby", `${id}-error`);
    inputElement.setAttribute("aria-invalid", "false");
  }

  const validationStateInput = document.createElement("input");
  validationStateInput.type = "hidden";
  validationStateInput.className = "form-validation-state";
  validationStateInput.value = "valid";

  const validateInput = (): boolean => {
    let error: string | null = null;

    if (validator) {
      const fieldValue = type === "file" ? inputElement : inputElement.value;
      const customError = validator(fieldValue);
      if (customError) {
        error = customError;
      }
    }

    if (
      !error &&
      (inputElement instanceof HTMLInputElement ||
        inputElement instanceof HTMLTextAreaElement ||
        inputElement instanceof HTMLSelectElement)
    ) {
      if (inputElement.validity.valueMissing) {
        error = "This field is required.";
      } else if (inputElement.validity.typeMismatch) {
        error =
          type === "email"
            ? "Enter a valid email address."
            : type === "url"
              ? "Enter a valid URL (including https://)."
              : "Enter a valid value.";
      } else if (inputElement.validity.rangeUnderflow) {
        error = "Value is too low.";
      } else if (inputElement.validity.rangeOverflow) {
        error = "Value is too high.";
      } else if (inputElement.validity.stepMismatch) {
        error = "Enter a valid step value.";
      } else if (inputElement.validity.badInput) {
        error = "Enter a valid number.";
      } else if (inputElement.validity.patternMismatch) {
        error = "Enter a value in the correct format.";
      }
    }

    if (type === "availability" && !error) {
      const enabledRows = Array.from(group.querySelectorAll(".availability-row")).filter((row) => {
        const checkbox = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
        return checkbox?.checked;
      });
      for (const row of enabledRows) {
        const inputs = row.querySelectorAll<HTMLInputElement>('input[type="time"]');
        const from = inputs[0]?.value;
        const to = inputs[1]?.value;
        if (!from || !to) {
          error = "Choose both start and end times for enabled days.";
          break;
        }
        if (to <= from) {
          error = "End time must be later than start time.";
          break;
        }
      }
    }

    if (error) {
      errorElement.textContent = error;
      errorElement.style.display = "block";
      inputElement.classList.add("form-input-error");
      inputElement.setAttribute("aria-invalid", "true");
      validationStateInput.value = "invalid";
    } else {
      errorElement.textContent = "";
      errorElement.style.display = "none";
      inputElement.classList.remove("form-input-error");
      inputElement.setAttribute("aria-invalid", "false");
      validationStateInput.value = "valid";
    }

    if (onValidationChange) {
      onValidationChange(!error);
    }
    return !error;
  };

  // --- 4. Event Subscriptions & Debouncing ---
  let debounceTimeout: ReturnType<typeof setTimeout> | null = null;

  const validateWithDebounce = () => {
    if (debounceTimeout) {
      clearTimeout(debounceTimeout);
    }
    debounceTimeout = setTimeout(validateInput, 300);
  };

  if (validationTrigger === "blur" || validationTrigger === "both") {
    inputElement.addEventListener("blur", () => {
      if (debounceTimeout) {
        clearTimeout(debounceTimeout);
      }
      validateInput();
    });
  }

  if (validationTrigger === "change" || validationTrigger === "both") {
    inputElement.addEventListener("change", validateWithDebounce);
    inputElement.addEventListener("input", validateWithDebounce);
  }

  if (type === "availability") {
    group.querySelectorAll("input").forEach((control) => {
      control.addEventListener("change", validateWithDebounce);
      control.addEventListener("input", validateWithDebounce);
    });
  }

  // Bind utilities onto element API references (fixed with textContent || "")
  const validatableInput = inputElement as CustomInputElement;
  validatableInput.validate = validateInput;
  validatableInput.isValid = () => validationStateInput.value === "valid";
  validatableInput.getError = () => errorElement.textContent || "";

  group.appendChild(inputElement);
  group.appendChild(errorElement);
  group.appendChild(validationStateInput);

  if (Array.isArray(additionalNodes)) {
    additionalNodes.forEach((node) => group.appendChild(node));
  }

  return group;
}

export function validateFormControls(form: HTMLFormElement): boolean {
  let isValid = true;

  form.querySelectorAll<HTMLElement>(".form-group").forEach((group) => {
    const control = group.querySelector<CustomInputElement>("input, select, textarea");
    if (!control) {
      return;
    }

    if (typeof control.validate === "function") {
      if (!control.validate()) {
        isValid = false;
      }
    } else if ("checkValidity" in control && !control.checkValidity()) {
      isValid = false;
    }
  });

  return isValid && form.checkValidity();
}

export function createFormGroup(config?: FormGroupConfig): HTMLDivElement {
  return createFormGroupWithValidation(config);
}

// Re-export type definitions for consumer convenience
export * from "./formTypes.js";
