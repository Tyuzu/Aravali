import { createElement } from "../../components/createElement.js";
import { navigate } from "../../routes/navigate.js";

interface DashboardLink {
  id: string;
  title: string;
  description: string;
  path: string;
  icon: string;
}

const DASHBOARD_LINKS: DashboardLink[] = [
  {
    id: "farm",
    title: "Farm Dashboard",
    description: "Manage crops, inventory, farm orders, and revenue.",
    path: "/dash/farms",
    icon: "🌾",
  },
  {
    id: "driver",
    title: "Driver Dashboard",
    description: "Track deliveries, duty status, earnings, and GPS activity.",
    path: "/dash/driver",
    icon: "🚚",
  },
  {
    id: "vendor",
    title: "Vendor Dashboard",
    description: "Manage bookings, requests, availability, and your vendor profile.",
    path: "/vendors/dashboard",
    icon: "🏪",
  },
  {
    id: "baito",
    title: "Baito Dashboard",
    description: "Manage posted jobs or review your worker applications.",
    path: "/baitos/dash",
    icon: "💼",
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
  },
];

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

  for (const dashboard of DASHBOARD_LINKS) {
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
