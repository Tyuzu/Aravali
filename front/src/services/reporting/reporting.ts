import { getState } from "../../state/state.js";
import { createElement } from "../../components/createElement.js";
import Modal from "../../components/ui/Modal.js";
import Notify from "../../components/ui/Notify.js";
import Button from "../../components/base/Button.js";
import { submitAppeal, submitReport, type ApiResponse } from "./api.js";
import "../../../css/subpages/reporting.css";

export type TargetType = "post" | "comment" | "user" | "item" | string;

export interface ReportReasonOption {
  value: string;
  label: string;
}

export interface ApiError extends Error {
  status?: number;
}

const REPORT_REASONS: ReportReasonOption[] = [
  { value: "", label: "Select a reason…" },
  { value: "Spam", label: "Spam" },
  { value: "Harassment", label: "Harassment" },
  { value: "Inappropriate", label: "Inappropriate" },
  { value: "Other", label: "Other" },
];

/**
 * Safely checks or writes to localStorage (handles Incognito / restricted storage)
 */
function isAlreadyReportedLocally(userId: string, targetType: string, targetId: string): boolean {
  try {
    return Boolean(localStorage.getItem(`reported:${userId}:${targetType}:${targetId}`));
  } catch {
    return false;
  }
}

function setReportedLocally(userId: string, targetType: string, targetId: string): void {
  try {
    localStorage.setItem(`reported:${userId}:${targetType}:${targetId}`, "1");
  } catch {
    // Ignore storage quota/security errors
  }
}

/**
 * Opens a modal to submit a content report.
 */
export function reportEntity(
  targetId: string,
  targetType: TargetType,
  parentType = "",
  parentId = ""
): void {
  const user = getState("user") as { userid?: string; id?: string } | undefined;
  const userId = user?.userid || user?.id;

  if (!userId) {
    Notify("You must be logged in to report content.", { type: "error" });
    return;
  }

  if (isAlreadyReportedLocally(userId, targetType, targetId)) {
    Notify("You already reported this item.", { type: "info" });
    return;
  }

  const content = createElement("div", { class: "report-modal-content" });

  const intro = createElement("p", { class: "report-modal-intro" }, [
    "Help us understand what is wrong with this content.",
  ]);

  const reasonField = createElement("div", { class: "report-field" });
  const reasonLabel = createElement("label", { htmlFor: "report-reason" }, ["Reason"]);
  const reasonSelect = createElement(
    "select",
    {
      id: "report-reason",
      class: "input-select",
      "aria-describedby": "report-reason-help",
    },
    REPORT_REASONS.map((opt) => createElement("option", { value: opt.value }, [opt.label]))
  ) as HTMLSelectElement;
  const reasonHelp = createElement("small", { id: "report-reason-help", class: "field-help" }, [
    "Required",
  ]);
  reasonField.append(reasonLabel, reasonSelect, reasonHelp);

  const notesField = createElement("div", { class: "report-field" });
  const notesLabelRow = createElement("div", { class: "report-label-row" }, [
    createElement("label", { htmlFor: "report-notes" }, ["Additional details"]),
    createElement("span", { class: "optional-label" }, ["Optional"]),
  ]);
  const notesTextarea = createElement(
    "textarea",
    {
      id: "report-notes",
      class: "input-textarea",
      rows: "4",
      maxlength: "1000",
      placeholder: "Add context that may help reviewers…",
      "aria-describedby": "report-notes-count",
    },
    []
  ) as HTMLTextAreaElement;
  const notesCount = createElement(
    "small",
    {
      id: "report-notes-count",
      class: "character-count",
    },
    ["0 / 1000"]
  );
  notesField.append(notesLabelRow, notesTextarea, notesCount);

  const messageP = createElement("p", {
    class: "error-message",
    role: "alert",
    "aria-live": "polite",
  }) as HTMLParagraphElement;

  let submitBtnNode: HTMLButtonElement;
  let cancelBtnNode: HTMLButtonElement;

  const { close } = Modal({
    title: "Report Content",
    content,
    size: "medium",
  });

  const handleSubmit = async () => {
    if (!reasonSelect.value) {
      messageP.textContent = "Please select a reason.";
      reasonSelect.focus();
      return;
    }

    submitBtnNode.disabled = true;
    cancelBtnNode.disabled = true;
    reasonSelect.disabled = true;
    notesTextarea.disabled = true;
    submitBtnNode.textContent = "Submitting…";
    messageP.textContent = "";

    const payload = {
      targetId,
      targetType,
      parentType,
      parentId,
      reason: reasonSelect.value,
      notes: notesTextarea.value.trim(),
    };

    try {
      const res: ApiResponse = await submitReport(payload);
      const isSuccess = Boolean(
        res?.reportId ||
        res?.status === "success" ||
        (res?.data && (res.data as Record<string, unknown>).reportId)
      );

      if (isSuccess) {
        setReportedLocally(userId, targetType, targetId);
        close();
        Notify("Report submitted. Thank you.", { type: "success" });
        return;
      }

      messageP.textContent = res?.error || res?.message || "Failed to submit report.";
    } catch (err) {
      const error = err as ApiError;
      if (error?.status === 409) {
        setReportedLocally(userId, targetType, targetId);
        close();
        Notify("You already reported this item.", { type: "info" });
        return;
      }
      messageP.textContent = "We couldn't submit your report. Please try again.";
    } finally {
      reasonSelect.disabled = false;
      notesTextarea.disabled = false;
      submitBtnNode.disabled = !reasonSelect.value;
      cancelBtnNode.disabled = false;
      submitBtnNode.textContent = "Submit Report";
    }
  };

  submitBtnNode = Button({
    title: "Submit Report",
    type: "button",
    disabled: true,
    classes: "button-primary",
    events: { click: handleSubmit },
  }) as HTMLButtonElement;

  cancelBtnNode = Button({
    title: "Cancel",
    type: "button",
    classes: "button-secondary",
    events: { click: close },
  }) as HTMLButtonElement;

  const actionsRow = createElement("div", { class: "modal-actions" }, [
    cancelBtnNode,
    submitBtnNode,
  ]);

  content.append(intro, reasonField, notesField, messageP, actionsRow);

  reasonSelect.addEventListener("change", () => {
    submitBtnNode.disabled = !reasonSelect.value;
    if (reasonSelect.value) {
      messageP.textContent = "";
    }
  });

  notesTextarea.addEventListener("input", () => {
    notesCount.textContent = `${notesTextarea.value.length} / 1000`;
  });

  requestAnimationFrame(() => reasonSelect.focus());
}

/**
 * Opens a modal to submit a content appeal.
 */
export function appealContent(targetId: string, targetType: TargetType): void {
  const user = getState("user") as { userid?: string; id?: string } | undefined;
  const userId = user?.userid || user?.id;

  if (!userId) {
    Notify("You must be logged in to submit an appeal.", { type: "error" });
    return;
  }

  const content = createElement("div", { class: "report-modal-content" });

  const info = createElement("p", { class: "report-modal-intro" }, [
    "Explain clearly why you believe this content should be restored.",
  ]);

  const notesField = createElement("div", { class: "report-field" });
  const textareaLabel = createElement("label", { htmlFor: "appeal-notes" }, ["Appeal explanation"]);
  const textarea = createElement(
    "textarea",
    {
      id: "appeal-notes",
      class: "input-textarea",
      rows: "5",
      minlength: "10",
      maxlength: "1000",
      placeholder: "Include relevant context for your appeal…",
      "aria-describedby": "appeal-notes-help appeal-notes-count",
    },
    []
  ) as HTMLTextAreaElement;
  const help = createElement("small", { id: "appeal-notes-help", class: "field-help" }, [
    "Minimum 10 characters",
  ]);
  const count = createElement(
    "small",
    {
      id: "appeal-notes-count",
      class: "character-count",
    },
    ["0 / 1000"]
  );
  notesField.append(textareaLabel, textarea, help, count);

  const messageP = createElement("p", {
    class: "error-message",
    role: "alert",
    "aria-live": "polite",
  }) as HTMLParagraphElement;

  let submitBtnNode: HTMLButtonElement;
  let cancelBtnNode: HTMLButtonElement;

  const { close } = Modal({
    title: "Submit Appeal",
    content,
    size: "medium",
  });

  const handleSubmit = async () => {
    const explanation = textarea.value.trim();
    if (explanation.length < 10) {
      messageP.textContent = "Please provide at least 10 characters.";
      textarea.focus();
      return;
    }

    submitBtnNode.disabled = true;
    cancelBtnNode.disabled = true;
    textarea.disabled = true;
    submitBtnNode.textContent = "Submitting…";
    messageP.textContent = "";

    try {
      const res: ApiResponse = await submitAppeal({
        userid: userId,
        targetId,
        targetType,
        reason: explanation,
      });

      const isSuccess = Boolean(
        res?.appealId ||
        res?.status === "success" ||
        (res?.data && (res.data as Record<string, unknown>).appealId)
      );

      if (isSuccess) {
        close();
        Notify("Appeal submitted for review.", { type: "success" });
        return;
      }

      messageP.textContent = res?.error || res?.message || "Failed to submit appeal.";
    } catch (err) {
      const error = err as ApiError;
      if (error?.status === 409) {
        messageP.textContent = "You already have a pending appeal.";
      } else {
        messageP.textContent = "We couldn't submit your appeal. Please try again.";
      }
    } finally {
      textarea.disabled = false;
      submitBtnNode.disabled = textarea.value.trim().length < 10;
      cancelBtnNode.disabled = false;
      submitBtnNode.textContent = "Submit Appeal";
    }
  };

  submitBtnNode = Button({
    title: "Submit Appeal",
    type: "button",
    disabled: true,
    classes: "button-primary",
    events: { click: handleSubmit },
  }) as HTMLButtonElement;

  cancelBtnNode = Button({
    title: "Cancel",
    type: "button",
    classes: "button-secondary",
    events: { click: close },
  }) as HTMLButtonElement;

  const actionsRow = createElement("div", { class: "modal-actions" }, [
    cancelBtnNode,
    submitBtnNode,
  ]);

  content.append(info, notesField, messageP, actionsRow);

  textarea.addEventListener("input", () => {
    submitBtnNode.disabled = textarea.value.trim().length < 10;
    count.textContent = `${textarea.value.length} / 1000`;
    if (textarea.value.trim().length >= 10) {
      messageP.textContent = "";
    }
  });

  requestAnimationFrame(() => textarea.focus());
}
