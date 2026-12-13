import { createElement } from "../../createElement.js";
import { homeSVG, menuSVG } from "../../svgs/featherSVGs";
import { getState, subscribe } from "../../../state/state.js";
import { goHome, toggleSidebar } from "../sidebar.js";
import { createIconButton } from "../../../utils/svgIconButton.js";

export interface StickyExtraOptions {
  imglink?: Node | (() => Node) | null;
}

export interface StickyAction {
  classSuffix: string;
  svgMarkup: string;
  onClick: (event?: MouseEvent | KeyboardEvent) => void;
  label: string;
  badgeCount?: number;
}

export type StickyActionFactory = (context: {
  isLoggedIn: boolean;
  unreadMessages: number;
  unreadNotifications: number;
}) => StickyAction[];

function createBadge(count: number): HTMLElement {
  return createElement(
    "span",
    {
      class: "nav-badge",
      "aria-label": `${count} unread`,
    },
    [count > 99 ? "99+" : String(count)]
  );
}

function stripVisibleTextLabel(button: HTMLElement): void {
  button.querySelectorAll(".button-label").forEach((label) => label.remove());
}

export function createVariantSticky(
  variant: string,
  getActions: StickyActionFactory,
  extraOptions: StickyExtraOptions = {}
): HTMLDivElement {
  const container = createElement("div", { class: "plypzstp" }) as HTMLDivElement;

  const updateNav = (): void => {
    const isLoggedIn = Boolean(getState("isLoggedIn") ?? getState("auth")?.isAuthenticated);
    const unreadMessages = (getState("unreadMessages") as number) || 0;
    const unreadNotifications = (getState("unreadNotifications") as number) || 0;
    const nextKey = `${variant}-${isLoggedIn}-${unreadMessages}-${unreadNotifications}-${!!extraOptions.imglink}`;

    if (container.dataset["stateKey"] === nextKey) return;
    container.dataset["stateKey"] = nextKey;

    const fragment = document.createDocumentFragment();

    const homeButton = createIconButton({
      classSuffix: "menu",
      svgMarkup: homeSVG,
      onClick: goHome,
      label: "Home",
    });
    stripVisibleTextLabel(homeButton);
    fragment.appendChild(homeButton);

    const menuButton = createIconButton({
      classSuffix: "menu",
      svgMarkup: menuSVG,
      onClick: toggleSidebar,
      label: "Open menu",
    });
    stripVisibleTextLabel(menuButton);
    fragment.appendChild(menuButton);

    for (const action of getActions({ isLoggedIn, unreadMessages, unreadNotifications })) {
      const button = createIconButton({
        classSuffix: action.classSuffix,
        svgMarkup: action.svgMarkup,
        onClick: action.onClick,
        label: action.label,
      });
      stripVisibleTextLabel(button);
      if (action.badgeCount && action.badgeCount > 0) {
        button.appendChild(createBadge(action.badgeCount));
      }
      fragment.appendChild(button);
    }

    container.replaceChildren(fragment);
  };

  updateNav();

  let frame: number | null = null;
  const scheduleUpdate = (): void => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => updateNav());
  };

  const subscriptions = [
    subscribe("token", scheduleUpdate),
    subscribe("user", scheduleUpdate),
    subscribe("isLoggedIn", scheduleUpdate),
    subscribe("auth", scheduleUpdate),
    subscribe("unreadMessages", scheduleUpdate),
    subscribe("unreadNotifications", scheduleUpdate),
  ];

  const observer = new MutationObserver(() => {
    Promise.resolve().then(() => {
      if (!document.body.contains(container)) {
        if (frame !== null) cancelAnimationFrame(frame);
        subscriptions.forEach((unsubscribe) => unsubscribe?.());
        observer.disconnect();
      }
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
  return container;
}
