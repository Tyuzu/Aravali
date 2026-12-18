export const saveNavOrder = (order: string[]): void => {
  localStorage.setItem("navOrder", JSON.stringify(order));
};

export const getNavOrder = (): string[] | null => {
  const stored = localStorage.getItem("navOrder");
  if (!stored) return null;

  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((href): href is string => typeof href === "string") : null;
  } catch {
    localStorage.removeItem("navOrder");
    return null;
  }
};

export const enableDragDrop = (ul: HTMLUListElement, toggle: HTMLInputElement): void => {
  let draggingEl: HTMLLIElement | null = null;
  let suppressClickTimer: number | undefined;
  const placeholder = document.createElement("li");
  placeholder.className = "navigation__placeholder";

  const finishDrag = (): void => {
    if (draggingEl) {
      draggingEl.classList.remove("dragging");
    }
    draggingEl = null;
    placeholder.remove();

    ul.dataset.dragJustEnded = "true";
    if (suppressClickTimer !== undefined) window.clearTimeout(suppressClickTimer);
    suppressClickTimer = window.setTimeout(() => {
      delete ul.dataset.dragJustEnded;
    }, 250);

    const order = Array.from(ul.children)
      .filter((el): el is HTMLLIElement => el !== placeholder && el instanceof HTMLLIElement)
      .map((el) => el.querySelector("a")?.getAttribute("href") || "")
      .filter(Boolean);

    saveNavOrder(order);
  };

  const updateDraggableState = (): void => {
    const isEditable = toggle.checked;
    ul.querySelectorAll<HTMLLIElement>(".navigation__item").forEach((item) => {
      item.setAttribute("draggable", isEditable ? "true" : "false");
      item.querySelector("a")?.setAttribute("draggable", "false");
    });
  };

  toggle.addEventListener("change", updateDraggableState);

  ul.addEventListener("click", (event: MouseEvent) => {
    if (ul.dataset.dragJustEnded === "true") {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  const onDragStart = (e: DragEvent): void => {
    if (!toggle.checked) {
      e.preventDefault();
      return;
    }
    const target = e.target as HTMLElement | null;
    draggingEl = target?.closest<HTMLLIElement>("li.navigation__item") || null;
    if (!draggingEl) {
      e.preventDefault();
      return;
    }

    draggingEl.classList.add("dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", draggingEl.textContent?.trim() || "nav-item");
    }
  };

  const onDragEnd = (): void => finishDrag();

  const onDragOver = (e: DragEvent): void => {
    if (!toggle.checked || !draggingEl) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";

    const target = (e.target as HTMLElement | null)?.closest<HTMLLIElement>("li.navigation__item");
    if (!target || target === draggingEl || target === placeholder) return;

    const rect = target.getBoundingClientRect();
    const next = (e.clientX - rect.left) / rect.width > 0.5;
    ul.insertBefore(placeholder, next ? target.nextSibling : target);
  };

  const onDrop = (e: DragEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    if (!toggle.checked) return;

    if (placeholder.parentNode && draggingEl) {
      ul.insertBefore(draggingEl, placeholder);
    }
    finishDrag();
  };

  ul.addEventListener("dragstart", onDragStart);
  ul.addEventListener("dragend", onDragEnd);
  ul.addEventListener("dragover", onDragOver);
  ul.addEventListener("drop", onDrop);
  updateDraggableState();
};
