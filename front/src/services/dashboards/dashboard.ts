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
    roles: ["worker", "admin"],
  },
  {
    id: "wallet",
    title: "Wallet",
    description: "View balances, transactions, transfers, and top-ups.",
    path: "/wallet",
    icon: "👛",
  },
  {
    id: "admin",
    title: "Admin Dashboard",
    description: "Open administrative tools and moderation workspaces.",
    path: "/admin",
    icon: "🛡️",
    roles: ["admin"],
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

function getCurrentUserRoles(): string[] {
  const state = getState();
  const user = state?.user as { roles?: unknown; role?: unknown } | null;
  const profile = state?.userProfile as { roles?: unknown; role?: unknown } | undefined;

  const roles = [
    ...normalizeRoles(state?.auth?.roles),
    ...normalizeRoles(state?.roles),
    ...normalizeRoles(profile?.roles ?? profile?.role),
    ...normalizeRoles(user?.roles ?? user?.role),
  ];

  return [...new Set(roles)];
}

export async function displayDash(content: HTMLElement, isLoggedIn: boolean): Promise<void> {
  content.replaceChildren();

  if (!isLoggedIn) {
    content.appendChild(
      createElement("div", { class: "dash-guest" }, [
        createElement("h2", {}, ["Welcome to your Dashboards"]),
        createElement("p", {}, ["Log in to view and navigate all your dashboards."]),
      ])
    );
    return;
  }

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

  const grid = createElement("div", {
    class: "central-dash-grid",
    "aria-label": "Available dashboards",
  }) as HTMLElement;

  const userRoles = getCurrentUserRoles();
  const visibleDashboards = DASHBOARD_LINKS.filter((dashboard) => {
    if (!dashboard.roles || dashboard.roles.length === 0) {
      return true;
    }

    return dashboard.roles.some((role) => userRoles.includes(role.toLowerCase()));
  });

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

  for (const dashboard of visibleDashboards) {
    const card = createElement(
      "a",
      {
        href: dashboard.path,
        class: "central-dash-card",
        "aria-label": `Open ${dashboard.title}`,
      },
      [
        createElement("span", { class: "central-dash-icon", "aria-hidden": "true" }, [
          dashboard.icon,
        ]),
        createElement("span", { class: "central-dash-card-content" }, [
          createElement("h2", {}, [dashboard.title]),
          createElement("p", {}, [dashboard.description]),
          createElement("span", { class: "central-dash-action" }, ["Open dashboard →"]),
        ]),
      ]
    ) as HTMLAnchorElement;

    card.addEventListener("click", (event) => {
      event.preventDefault();
      void navigate(dashboard.path);
    });

    grid.appendChild(card);
  }

  page.appendChild(grid);
  content.appendChild(page);
}
