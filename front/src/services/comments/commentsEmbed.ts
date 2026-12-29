import {
  createCommentsSection,
  destroyCommentsSection,
  type SortOption,
} from "./comments"; // adjust path to your current file

export interface EmbedCommentsOptions {
  target: HTMLElement | ShadowRoot;
  entityType: string;
  entityId: string | number;
  currentUser?: unknown;
  /** Optional override for host/embed environments */
  onNavigate?: (path: string) => void;
  onReport?: (payload: {
    commentId: string;
    targetType: "comment";
    entityType: string;
    entityId: string;
  }) => void;
  /** Optional CSS text to inject into ShadowRoot */
  cssText?: string;
  initialSort?: SortOption;
}

export interface CommentsWidgetHandle {
  element: HTMLDivElement;
  unmount: () => void;
}

export function mountCommentsWidget(options: EmbedCommentsOptions): CommentsWidgetHandle {
  const { target, entityType, entityId, currentUser = null, cssText } = options;

  let styleEl: HTMLStyleElement | null = null;
  if (cssText && "adoptedStyleSheets" in target === false) {
    styleEl = document.createElement("style");
    styleEl.textContent = cssText;
    target.prepend(styleEl);
  } else if (cssText && target instanceof ShadowRoot) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(cssText);
    target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
  }

  const element = createCommentsSection(entityType, entityId, currentUser);
  target.appendChild(element);

  const unmount = () => {
    destroyCommentsSection(entityType, entityId);
    element.remove();
    styleEl?.remove();
  };

  return { element, unmount };
}