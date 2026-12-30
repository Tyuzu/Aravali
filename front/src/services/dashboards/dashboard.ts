import { createElement } from "../../components/createElement.js";
import { navigate } from "../../routes/navigate.js";
import { getState } from "../../state/state.js";

interface DashboardLink {
  id: string;
  title: string;
  description: string;
  path: string;
  icon: string;
  roles?: string[];
  actionLabel?: string;
}

const DASHBOARD_LINKS: DashboardLink[] = [
  {
    id: "farm",
    title: "Farm Dashboard",
    description: "Manage crops, inventory, farm orders, and revenue.",
    path: "/dash/farms",
    icon: "🌾",
    roles: ["farmer", "admin"],
  },
  {
    id: "products",
    title: "Products Dashboard",
    description: "Create listings, manage pricing, stock levels, and product orders.",
    path: "/dash/products",
    icon: "📦",
    roles: ["seller", "vendor", "admin"],
  },
  {
    id: "driver",
    title: "Driver Dashboard",
    description: "Track deliveries, duty status, earnings, and GPS activity.",
    path: "/dash/driver",
    icon: "🚚",
    roles: ["driver", "courier", "admin"],
  },
  {
    id: "vendor",
    title: "Vendor Dashboard",
    description: "Manage bookings, requests, availability, and your vendor profile.",
    path: "/vendors/dashboard",
    icon: "🏪",
    roles: ["vendor", "admin"],
  },
  {
    id: "baito",
    title: "Baito Dashboard",
    description: "Manage posted jobs or review your worker applications.",
    path: "/baitos/dash",
    icon: "💼",
    roles: ["worker", "applicant", "employer", "admin"],
  },
  {
    id: "wallet",
    title: "Wallet",
    description: "View balances, transactions, transfers, and top-ups.",
    path: "/wallet",
    icon: "👛",
    actionLabel: "Open wallet →",
  },
  {
    id: "admin",
    title: "Admin Dashboard",
    description: "Open administrative tools and moderation workspaces.",
    path: "/admin",
    icon: "🛡️",
    roles: ["admin"],
    actionLabel: "Open admin →",
  },
];

function normalizeRoles(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((role): role is string => typeof role === "string" && role.trim().length > 0)
      .map((role) => role.trim().toLowerCase());
  }

  if (typeof value === "string" && value.trim()) {
    return [value.trim().toLowerCase()];
  }

  return [];
}

function getCurrentUserRoleSet(): Set<string> {
  const state = getState();
  const user = state?.user as { roles?: unknown; role?: unknown } | null;
  const profile = state?.userProfile as { roles?: unknown; role?: unknown } | undefined;

  return new Set([
    ...normalizeRoles(state?.auth?.roles),
    ...normalizeRoles(state?.roles),
    ...normalizeRoles(profile?.roles ?? profile?.role),
    ...normalizeRoles(user?.roles ?? user?.role),
  ]);
}

function canAccessDashboard(dashboard: DashboardLink, userRoles: Set<string>): boolean {
  if (!dashboard.roles || dashboard.roles.length === 0) {
    return true;
  }

  return dashboard.roles.some((role) => userRoles.has(role));
}

function shouldInterceptClick(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

function createDashboardCard(dashboard: DashboardLink): HTMLAnchorElement {
  return createElement(
    "a",
    {
      href: dashboard.path,
      class: "central-dash-card",
      "data-dashboard-id": dashboard.id,
      "aria-label": `Open ${dashboard.title}`,
    },
    [
      createElement("span", { class: "central-dash-icon", "aria-hidden": "true" }, [
        dashboard.icon,
      ]),
      createElement("span", { class: "central-dash-card-content" }, [
        createElement("h2", {}, [dashboard.title]),
        createElement("p", {}, [dashboard.description]),
        createElement("span", { class: "central-dash-action" }, [
          dashboard.actionLabel ?? "Open dashboard →",
        ]),
      ]),
    ]
  ) as HTMLAnchorElement;
}

export function displayDash(content: HTMLElement, isLoggedIn: boolean): void {
  content.replaceChildren();

  if (!isLoggedIn) {
    const loginBtn = createElement("a", { href: "/login", class: "dash-login-btn" }, [
      "Log in",
    ]) as HTMLAnchorElement;

    loginBtn.addEventListener("click", (event) => {
      if (!shouldInterceptClick(event)) return;
      event.preventDefault();
      void navigate("/login");
    });

    content.appendChild(
      createElement("section", { class: "dash-guest" }, [
        createElement("h2", {}, ["Welcome to your Dashboards"]),
        createElement("p", {}, ["Log in to view and navigate all your dashboards."]),
        loginBtn,
      ])
    );
    return;
  }

  const userRoles = getCurrentUserRoleSet();
  const visibleDashboards = DASHBOARD_LINKS.filter((dashboard) =>
    canAccessDashboard(dashboard, userRoles)
  );

  const page = createElement("section", { class: "central-dash" }, [
    createElement("header", { class: "central-dash-header" }, [
      createElement("div", {}, [
        createElement("p", { class: "central-dash-eyebrow" }, ["Workspace"]),
        createElement("h1", {}, ["Dashboards"]),
        createElement("p", { class: "central-dash-subtitle" }, [
          "Choose a dashboard to manage your work across Aravali.",
        ]),
      ]),
    ]),
  ]) as HTMLElement;

  if (visibleDashboards.length === 0) {
    page.appendChild(
      createElement("div", { class: "empty-state" }, [
        createElement("h2", {}, ["No dashboards available"]),
        createElement("p", {}, [
          "No dashboard is assigned to your current roles. Request a role to unlock a workspace.",
        ]),
      ])
    );
    content.appendChild(page);
    return;
  }

  const grid = createElement(
    "nav",
    {
      class: "central-dash-grid",
      "aria-label": "Available dashboards",
    },
    visibleDashboards.map(createDashboardCard)
  ) as HTMLElement;

  grid.addEventListener("click", (event) => {
    if (!shouldInterceptClick(event)) return;

    const target = event.target as HTMLElement | null;
    const card = target?.closest<HTMLAnchorElement>("a.central-dash-card");
    if (!card) return;

    const path = card.getAttribute("href");
    if (!path) return;

    event.preventDefault();
    void navigate(path);
  });

  page.appendChild(grid);
  content.appendChild(page);
}