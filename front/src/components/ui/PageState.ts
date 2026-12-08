import { createElement } from "../createElement.js";

export interface PageStateOptions {
  className?: string;
  role?: "status" | "alert";
}

export function renderLoadingState(container: HTMLElement, message = "Loading…"): void {
  container.replaceChildren(
    createElement(
      "p",
      {
        class: "page-loading-state",
        role: "status",
        "aria-live": "polite",
      },
      [message]
    )
  );
}

export function renderEmptyState(
  container: HTMLElement,
  message: string,
  options: PageStateOptions = {}
): void {
  container.replaceChildren(
    createElement(
      "p",
      {
        class: options.className ?? "empty-state",
        role: options.role ?? "status",
      },
      [message]
    )
  );
}

export function renderErrorState(
  container: HTMLElement,
  message = "Something went wrong.",
  options: PageStateOptions = {}
): void {
  container.replaceChildren(
    createElement(
      "p",
      {
        class: options.className ?? "error-state",
        role: options.role ?? "alert",
        "aria-live": "assertive",
      },
      [message]
    )
  );
}
