import { navigate } from "../../routes/navigate.js";
import { getState } from "../../state/state.js";
import { createElement } from "../../components/createElement.js";
import ToggleSwitch from "../../components/ui/ToggleSwitch.js";
import { submitRoleRequest } from "../admin/roleManagement.js";
import { getMyAppeals, type Appeal } from "../reporting/api.js";
import {
  loadSettingsRequest,
  updateSettingRequest,
  type SettingSchemaItem,
  type SettingsValues,
} from "./api.js";
import { applyModerator } from "../admin/moderatorManagement.js";

// --- UI Helpers ---

function createContainer(): HTMLElement {
  return createElement("div", { id: "settings-container" });
}

function createLoadingIndicator(): HTMLElement {
  return createElement("div", { class: "settings-loading" }, ["Loading settings..."]);
}

function createErrorContainer(message = ""): HTMLElement {
  return createElement("div", { class: "settings-error" }, [message]);
}

function showToast(message: string, isError = false): void {
  const toast = createElement(
    "div",
    {
      class: `settings-toast ${isError ? "error" : "success"}`,
      role: "status",
    },
    [message]
  );

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 2500);
}

// --- API Layer ---

async function updateSetting(type: string, value: unknown): Promise<boolean> {
  try {
    const response = await updateSettingRequest(type, value);

    if (!response || response.status !== "success") {
      throw new Error(response?.message || "Update failed");
    }

    showToast("Saved");
    return true;
  } catch (error) {
    console.error(`Failed to update setting [${type}]:`, error);
    showToast("Failed to save", true);
    return false;
  }
}

async function loadSettings(): Promise<{ schema: SettingSchemaItem[]; values: SettingsValues }> {
  return await loadSettingsRequest();
}

// --- Dynamic Control Factories ---

function createToggle(setting: SettingSchemaItem, value: unknown, inputId: string): HTMLElement {
  let isUpdating = false;

  const toggle = ToggleSwitch({
    id: inputId,
    checked: Boolean(value),
    onToggle: async (checked: boolean) => {
      if (isUpdating) {
        return;
      }
      isUpdating = true;

      const success = await updateSetting(setting.type, checked);
      if (!success) {
        // Rollback visual checkbox state if update failed
        const input = toggle.querySelector<HTMLInputElement>("input");
        if (input) {
          input.checked = !checked;
        }
      }
      isUpdating = false;
    },
  });

  return toggle;
}

function createSelect(
  setting: SettingSchemaItem,
  value: unknown,
  inputId: string
): HTMLSelectElement {
  const options = (setting.options || []).map((option) =>
    createElement(
      "option",
      {
        value: option,
        selected: option === value,
      },
      [option.charAt(0).toUpperCase() + option.slice(1)]
    )
  );

  let previousValue = String(value ?? "");

  const select = createElement(
    "select",
    {
      id: inputId,
      class: "setting-select",
      events: {
        change: async (e: Event) => {
          const target = e.target as HTMLSelectElement;
          const newValue = target.value;
          const success = await updateSetting(setting.type, newValue);
          if (success) {
            previousValue = newValue;
          } else {
            target.value = previousValue; // Revert on API failure
          }
        },
      },
    },
    options
  ) as HTMLSelectElement;

  return select;
}

function createInputControl(
  setting: SettingSchemaItem,
  value: unknown,
  inputId: string,
  type = "text"
): HTMLInputElement {
  const initialValue = type === "number" ? String(value ?? 0) : String(value ?? "");

  let originalValue = initialValue;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const saveValue = async (inputEl: HTMLInputElement): Promise<void> => {
    const newValue = type === "number" ? Number(inputEl.value) : inputEl.value;
    if (String(newValue) === originalValue) {
      return;
    }

    const success = await updateSetting(setting.type, newValue);
    if (success) {
      originalValue = String(newValue);
    } else {
      inputEl.value = originalValue; // Revert visually on API failure
    }
  };

  const input = createElement("input", {
    type,
    id: inputId,
    value: initialValue,
    class: "setting-input",
    events: {
      focus: (e: Event) => {
        const target = e.target as HTMLInputElement;
        originalValue = target.value;
      },
      input: (e: Event) => {
        if (debounceTimer) {
          clearTimeout(debounceTimer);
        }
        const target = e.target as HTMLInputElement;
        debounceTimer = setTimeout(() => saveValue(target), 800);
      },
      blur: (e: Event) => {
        if (debounceTimer) {
          clearTimeout(debounceTimer);
        }
        const target = e.target as HTMLInputElement;
        saveValue(target);
      },
    },
  }) as HTMLInputElement;

  return input;
}

function createControl(setting: SettingSchemaItem, value: unknown, inputId: string): HTMLElement {
  switch (setting.control) {
    case "toggle":
      return createToggle(setting, value, inputId);
    case "select":
      return createSelect(setting, value, inputId);
    case "time":
      return createInputControl(setting, value, inputId, "time");
    case "number":
      return createInputControl(setting, value, inputId, "number");
    default:
      return createInputControl(setting, value, inputId, "text");
  }
}

// --- Card & Layout Rendering ---

function createSettingCard(setting: SettingSchemaItem, value: unknown): HTMLElement {
  const inputId = `setting-${setting.type}`;

  const title = createElement("label", { htmlFor: inputId, class: "setting-title" }, [
    setting.label,
  ]);

  const description = createElement("p", { class: "setting-description" }, [setting.description]);

  const info = createElement("div", { class: "setting-info" }, [title, description]);

  const controlContainer = createElement("div", { class: "setting-control" }, [
    createControl(setting, value, inputId),
  ]);

  return createElement("div", { class: "setting-card" }, [info, controlContainer]);
}

async function createAppealStatusCard(): Promise<HTMLElement> {
  const title = createElement("h3", { class: "setting-title" }, ["Appeal status"]);
  const description = createElement("p", { class: "setting-description" }, [
    "Track your submitted appeals and see whether they are still pending or have been reviewed.",
  ]);
  const info = createElement("div", { class: "setting-info" }, [title, description]);

  const listHost = createElement("div", { class: "setting-control" });

  try {
    const appeals = await getMyAppeals();
    if (!appeals || appeals.length === 0) {
      listHost.appendChild(
        createElement("p", { class: "setting-description" }, ["No appeals submitted yet."])
      );
      return createElement("div", { class: "setting-card" }, [info, listHost]);
    }

    const rows = appeals.map((appeal: Appeal) => {
      const item = createElement("div", { class: "setting-card" }, []);
      const label = createElement("strong", {}, [
        appeal.targetType ? `${appeal.targetType} appeal` : "Appeal",
      ]);
      const status = createElement("span", {}, [String(appeal.status || "pending")]);
      status.style.textTransform = "capitalize";
      status.style.marginLeft = "8px";

      const summary = createElement("p", { class: "setting-description" }, [
        `${appeal.reason || "No reason provided."}`,
      ]);

      const meta = createElement("p", { class: "setting-description" }, [
        `Status: ${String(appeal.status || "pending")}${appeal.reviewNotes ? ` · ${appeal.reviewNotes}` : ""}`,
      ]);

      item.appendChild(label);
      item.appendChild(status);
      item.appendChild(summary);
      item.appendChild(meta);
      return item;
    });

    rows.forEach((row) => listHost.appendChild(row));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load appeals.";
    listHost.appendChild(createElement("p", { class: "setting-description" }, [message]));
  }

  return createElement("div", { class: "setting-card" }, [info, listHost]);
}

function createRoleAccessCard(): HTMLElement {
  const existingRoles = Array.isArray(getState("roles")) ? (getState("roles") as string[]) : [];
  const availableRoles = ["farmer", "worker", "admin"].filter(
    (role) => !existingRoles.includes(role)
  );

  const title = createElement("h3", { class: "setting-title" }, ["Role access"]);
  const description = createElement("p", { class: "setting-description" }, [
    "Apply for additional access, such as farmer, worker, or admin permissions.",
  ]);
  const info = createElement("div", { class: "setting-info" }, [title, description]);

  const select = createElement("select", { class: "setting-select" }) as HTMLSelectElement;
  if (availableRoles.length === 0) {
    const option = createElement("option", { value: "" }, ["You already have all available roles"]);
    select.appendChild(option);
    select.disabled = true;
  } else {
    availableRoles.forEach((role) => {
      select.appendChild(
        createElement("option", { value: role }, [role.charAt(0).toUpperCase() + role.slice(1)])
      );
    });
  }

  const reason = createElement("input", {
    type: "text",
    class: "setting-input",
    placeholder: "Tell us why you want this role",
    value: "",
    disabled: availableRoles.length === 0,
  }) as HTMLInputElement;

  const button = createElement(
    "button",
    {
      class: "buttonx",
      type: "button",
      disabled: availableRoles.length === 0,
    },
    ["Apply for role"]
  ) as HTMLButtonElement;

  button.addEventListener("click", async () => {
    const role = select.value;
    const text = reason.value.trim();
    if (!role) {
      showToast("Choose a role first.", true);
      return;
    }
    if (!text) {
      showToast("Please add a brief reason for the role request.", true);
      return;
    }

    button.disabled = true;
    try {
      await submitRoleRequest({ role, reason: text });
      showToast("Role request submitted.");
      reason.value = "";
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to submit role request.";
      showToast(message, true);
    } finally {
      button.disabled = availableRoles.length === 0;
    }
  });

  const control = createElement("div", { class: "setting-control" }, [select, reason, button]);
  return createElement("div", { class: "setting-card" }, [info, control]);
}

function createModeratorAccessCard(): HTMLElement {
  const existingRoles = Array.isArray(getState("roles")) ? (getState("roles") as string[]) : [];
  const alreadyModerator = existingRoles.some((role) => role.toLowerCase() === "moderator");

  const title = createElement("h3", { class: "setting-title" }, ["Moderator access"]);
  const description = createElement("p", { class: "setting-description" }, [
    alreadyModerator
      ? "Your account has moderator access."
      : "Apply to review reports, appeals, and flagged content.",
  ]);
  const info = createElement("div", { class: "setting-info" }, [title, description]);

  const reason = createElement("textarea", {
    class: "setting-input",
    placeholder: "Tell us why you want moderator access",
    rows: "3",
    disabled: alreadyModerator,
  }) as HTMLTextAreaElement;

  const button = createElement(
    "button",
    { class: "buttonx", type: "button", disabled: alreadyModerator },
    [alreadyModerator ? "Moderator access granted" : "Apply for moderator"]
  ) as HTMLButtonElement;

  button.addEventListener("click", async () => {
    const text = reason.value.trim();
    if (text.length < 10) {
      showToast("Please provide at least 10 characters.", true);
      reason.focus();
      return;
    }

    button.disabled = true;
    try {
      await applyModerator(text);
      showToast("Moderator application submitted.");
      reason.value = "";
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to submit moderator application.";
      showToast(message, true);
    } finally {
      button.disabled = alreadyModerator;
    }
  });

  const control = createElement("div", { class: "setting-control" }, [reason, button]);
  return createElement("div", { class: "setting-card" }, [info, control]);
}

function renderSettings(
  container: HTMLElement,
  schema: SettingSchemaItem[],
  values: SettingsValues
): void {
  const categories = new Map<string, HTMLElement>();
  const fragment = document.createDocumentFragment();

  schema.forEach((setting) => {
    const categoryName = setting.category || "General";

    if (!categories.has(categoryName)) {
      const heading = createElement("h2", { class: "settings-category-title" }, [categoryName]);
      const body = createElement("div", { class: "settings-category-body" });

      const section = createElement("section", { class: "settings-category" }, [heading, body]);

      fragment.appendChild(section);
      categories.set(categoryName, body);
    }

    const categoryBody = categories.get(categoryName)!;
    categoryBody.appendChild(createSettingCard(setting, values[setting.type]));
  });

  const roleSection = createElement("section", { class: "settings-category" }, [
    createElement("h2", { class: "settings-category-title" }, ["Access Requests"]),
    createElement("div", { class: "settings-category-body" }, [
      createRoleAccessCard(),
      createModeratorAccessCard(),
    ]),
  ]);
  fragment.appendChild(roleSection);

  container.appendChild(fragment);
}

async function renderAppealStatus(container: HTMLElement): Promise<void> {
  const section = createElement("section", { class: "settings-category" }, [
    createElement("h2", { class: "settings-category-title" }, ["Appeal Status"]),
    createElement("div", { class: "settings-category-body" }, [await createAppealStatusCard()]),
  ]);
  container.appendChild(section);
}

// --- Main Entry Point ---

export async function displaySettings(
  isLoggedIn: boolean,
  settingsSec: HTMLElement
): Promise<void> {
  if (!isLoggedIn) {
    navigate("/login");
    return;
  }

  const container = createContainer();
  container.appendChild(createLoadingIndicator());
  settingsSec.replaceChildren(container);

  try {
    const { schema, values } = await loadSettings();

    container.replaceChildren();
    renderSettings(container, schema, values);
    await renderAppealStatus(container);
  } catch (err) {
    const error = err as Error;
    console.error("Display settings error:", error);
    container.replaceChildren(
      createErrorContainer(error.message || "Failed to load settings. Please try again.")
    );
  }
}
