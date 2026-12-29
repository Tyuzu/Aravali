import "../../../css/subpages/notices.css";
import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import Modal, { type ModalResult } from "../../components/ui/Modal.js";
import Datex from "../../components/base/Datex.js";
import {
  createFormGroup,
  validateFormControls,
  type CustomInputElement,
} from "../../components/form/createFormGroupEnhanced.js";
import {
  fetchNotices,
  createNotice,
  updateNotice,
  deleteNotice,
  type Notice,
} from "./api.js";

/* ------------------------------------------------------
   Types & Interfaces
------------------------------------------------------ */
export interface OpenNoticeFormOptions {
  notice?: Partial<Notice>;
  entityType: string;
  entityId: string | number;
  container: HTMLElement;
  isCreator: boolean;
  isEdit?: boolean;
}

export interface OpenNoticeModalOptions {
  entityType: string;
  entityId: string | number;
  container: HTMLElement;
  isCreator: boolean;
}

interface NoticeFilters {
  search: string;
  date: string;
}

const SUMMARY_MAX_LENGTH = 80;
let instanceCounter = 0;

/* ------------------------------------------------------
   Helpers
------------------------------------------------------ */
function setBannerMessage(banner: HTMLElement, message?: string): void {
  if (message) {
    banner.textContent = message;
    banner.classList.remove("hidden");
  } else {
    banner.textContent = "";
    banner.classList.add("hidden");
  }
}

function formatExcerpt(notice: Notice): string {
  const source = (notice.summary || notice.content || "").trim();
  return source.length > SUMMARY_MAX_LENGTH
    ? `${source.slice(0, SUMMARY_MAX_LENGTH).trimEnd()}...`
    : source;
}

function toIsoDateKey(createdAt?: string): string {
  if (!createdAt) return "";
  if (createdAt.includes("T")) return createdAt.split("T")[0];
  const parsed = new Date(createdAt);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().split("T")[0];
}

function filterNotices(notices: Notice[], { search, date }: NoticeFilters): Notice[] {
  const normalizedSearch = search.trim().toLowerCase();

  return notices.filter((notice) => {
    const haystack = `${notice.title || ""} ${notice.summary || ""} ${notice.content || ""}`
      .toLowerCase();
    const matchesText = !normalizedSearch || haystack.includes(normalizedSearch);
    const matchesDate = !date || toIsoDateKey(notice.createdAt) === date;
    return matchesText && matchesDate;
  });
}

/* ------------------------------------------------------
   Modal Form for Add / Edit
------------------------------------------------------ */
function openNoticeForm({
  notice = {},
  entityType,
  entityId,
  container,
  isCreator,
  isEdit = false,
}: OpenNoticeFormOptions): void {
  let modalInstance: ModalResult<boolean> | null = null;
  let isSubmitting = false;

  const formId = `notice-form-${++instanceCounter}`;
  const titleInputId = `notice-title-input-${instanceCounter}`;
  const contentInputId = `notice-content-input-${instanceCounter}`;

  const form = createElement("form", {
    id: formId,
    class: "notice-form",
    novalidate: "true",
  }) as HTMLFormElement;

  const titleGroup = createFormGroup({
    type: "text",
    id: titleInputId,
    name: "title",
    label: "Title",
    value: notice.title || "",
    placeholder: "Enter notice title",
    required: true,
    validationTrigger: "both",
    validator: (val) => (String(val ?? "").trim() ? null : "Title is required."),
  });

  const contentGroup = createFormGroup({
    type: "textarea",
    id: contentInputId,
    name: "content",
    label: "Content",
    value: notice.content || "",
    placeholder: "Write notice details...",
    required: true,
    validationTrigger: "both",
    additionalProps: { rows: 5 },
    validator: (val) => (String(val ?? "").trim() ? null : "Content is required."),
  });

  const titleInput = titleGroup.querySelector<HTMLInputElement>("input");
  const contentInput = contentGroup.querySelector<HTMLTextAreaElement>("textarea");

  if (titleInput) {
    titleInput.id ||= titleInputId;
    titleInput.name ||= "title";
  }
  if (contentInput) {
    contentInput.id ||= contentInputId;
    contentInput.name ||= "content";
  }

  const errorBanner = createElement("div", {
    class: "form-error hidden",
    role: "alert",
  }) as HTMLDivElement;

  const defaultBtnLabel = isEdit ? "Save Changes" : "Create Notice";
  const saveBtn = Button({
    title: defaultBtnLabel,
    classes: "buttonx",
  }) as HTMLButtonElement;
  saveBtn.type = "submit";

  form.append(titleGroup, contentGroup, errorBanner, saveBtn);

  form.addEventListener("submit", async (e: Event) => {
    e.preventDefault();
    if (isSubmitting) return;

    setBannerMessage(errorBanner);

    if (!validateFormControls(form)) {
      form.querySelector<CustomInputElement>(".form-input-error")?.focus();
      return;
    }

    const title = titleInput?.value.trim() ?? "";
    const content = contentInput?.value.trim() ?? "";

    isSubmitting = true;
    saveBtn.disabled = true;
    saveBtn.textContent = isEdit ? "Saving..." : "Creating...";

    try {
      const saved =
        isEdit && notice.noticeid != null
          ? await updateNotice(entityType, entityId, notice.noticeid, { title, content })
          : await createNotice(entityType, entityId, { title, content });

      const isSaved = Boolean(saved && (saved.noticeid != null || Object.keys(saved).length > 0));
      if (!isSaved) {
        setBannerMessage(errorBanner, "Failed to save notice.");
        return;
      }

      modalInstance?.close(true);
      await displayNotices(entityType, entityId, container, isCreator);
    } catch (err) {
      console.error("Failed to save notice", err);
      setBannerMessage(
        errorBanner,
        err instanceof Error ? err.message : "Failed to save notice. Please try again."
      );
    } finally {
      isSubmitting = false;
      saveBtn.disabled = false;
      saveBtn.textContent = defaultBtnLabel;
    }
  });

  modalInstance = Modal<boolean>({
    title: isEdit ? "Edit Notice" : "Add Notice",
    content: form,
    size: "medium",
    autofocusSelector: `#${titleInputId}`,
  });
}

/* ------------------------------------------------------
   Single Notice Modal
------------------------------------------------------ */
function openNoticeModal(
  notice: Notice,
  { entityType, entityId, container, isCreator }: OpenNoticeModalOptions
): void {
  let modalInstance: ModalResult<boolean> | null = null;

  const modalContent = createElement("div", { class: "notice-modal-content" }, [
    createElement("h3", {}, [notice.title || "Untitled Notice"]),
    createElement("p", { class: "notice-modal-text" }, [notice.content || notice.summary || ""]),
    createElement("small", {}, [`Posted on ${Datex(notice.createdAt, true)}`]),
  ]);

  if (isCreator && notice.noticeid != null) {
    const noticeId = notice.noticeid;
    const statusBanner = createElement("div", {
      class: "form-error hidden",
      role: "alert",
    });

    const editBtn = Button({
      title: "✏️ Edit",
      classes: "buttonx",
      events: {
        click: () => {
          modalInstance?.close(false);
          openNoticeForm({
            notice,
            entityType,
            entityId,
            container,
            isCreator,
            isEdit: true,
          });
        },
      },
    });

    const delBtn = Button({
      title: "🗑️ Delete",
      classes: "buttonx",
      events: {
        click: async () => {
          if (!window.confirm("Delete this notice?")) return;

          try {
            const res = await deleteNotice(entityType, entityId, noticeId);
            if (!res?.success) {
              setBannerMessage(statusBanner, "Failed to delete notice.");
              return;
            }
            modalInstance?.close(true);
            await displayNotices(entityType, entityId, container, isCreator);
          } catch (err) {
            console.error("Failed to delete notice", err);
            setBannerMessage(
              statusBanner,
              err instanceof Error ? err.message : "Failed to delete notice."
            );
          }
        },
      },
    });

    const actions = createElement("div", { class: "notice-modal-actions" }, [editBtn, delBtn]);
    modalContent.append(statusBanner, actions);
  }

  modalInstance = Modal<boolean>({
    title: "Notice",
    content: modalContent,
    size: "medium",
  });
}

/* ------------------------------------------------------
   List Rendering & Filtering
------------------------------------------------------ */
function createNoticeItem(notice: Notice, onOpen: () => void): HTMLElement {
  const item = createElement(
    "div",
    { class: "notice-item", tabindex: "0", role: "button" },
    [
      createElement("h4", {}, [notice.title || "Untitled"]),
      createElement("p", {}, [formatExcerpt(notice)]),
      createElement("small", {}, [`Posted on ${Datex(notice.createdAt, true)}`]),
    ]
  ) as HTMLElement;

  item.addEventListener("click", onOpen);
  item.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen();
    }
  });

  return item;
}

export async function displayNotices(
  entityType: string,
  entityId: string | number,
  container: HTMLElement,
  isCreator: boolean
): Promise<void> {
  container.replaceChildren();

  const scopeKey = `${entityType}-${entityId}-${++instanceCounter}`;
  const searchId = `notice-search-${scopeKey}`;
  const dateId = `notice-date-filter-${scopeKey}`;

  const headerChildren: HTMLElement[] = [createElement("h3", {}, ["Notices"]) as HTMLElement];
  if (isCreator) {
    headerChildren.push(
      Button({
        title: "➕ Add Notice",
        id: `addNoticeBtn-${scopeKey}`,
        classes: "buttonx secondary notice-add-btn",
        events: {
          click: () => openNoticeForm({ entityType, entityId, container, isCreator }),
        },
      })
    );
  }

  const searchInput = createElement("input", {
    id: searchId,
    name: "noticeSearch",
    type: "text",
    placeholder: "Search title or summary...",
    class: "notice-search",
    "aria-label": "Search notices",
    autocomplete: "off",
  }) as HTMLInputElement;

  const dateInput = createElement("input", {
    id: dateId,
    name: "noticeDateFilter",
    type: "date",
    class: "notice-date-filter",
    "aria-label": "Filter notices by date",
    autocomplete: "off",
  }) as HTMLInputElement;

  const list = createElement("div", { id: `notice-list-${scopeKey}` });
  const status = createElement("p", {}, ["Loading notices..."]);

  container.append(
    createElement("div", { id: "notice-header" }, headerChildren),
    createElement("div", { class: "notice-controls" }, [searchInput, dateInput]),
    status,
    list
  );

  let notices: Notice[] = [];
  try {
    notices = await fetchNotices(entityType, entityId);
    status.remove();
  } catch (err) {
    console.error("Failed to load notices", err);
    status.textContent = "Could not load notices. Please try again.";
    return;
  }

  const renderFiltered = (): void => {
    const filtered = filterNotices(notices, {
      search: searchInput.value,
      date: dateInput.value,
    });

    list.replaceChildren();
    if (filtered.length === 0) {
      list.appendChild(createElement("p", {}, ["No notices match the criteria."]));
      return;
    }

    const items = filtered.map((notice) =>
      createNoticeItem(notice, () =>
        openNoticeModal(notice, { entityType, entityId, container, isCreator })
      )
    );
    list.append(...items);
  };

  renderFiltered();

  searchInput.addEventListener("input", renderFiltered);
  dateInput.addEventListener("change", renderFiltered);
}