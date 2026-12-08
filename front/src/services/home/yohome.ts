import "../../../css/inistyles/home.css";
import "../../../css/inistyles/hming.css";
import { clearElement } from "./listingcon.js";
import {
  createWeatherInfoWidget,
  createAuthForms,
  createNavWrapper,
  createSearchBar,
} from "./homeHelpers.js";
import { createListingTabs } from "./listingcon.js";
import { adspace } from "../../services/ads/newads.js";
import { createMainLayout } from "../../components/layout/mainLayout.js";
import { createAsideContent } from "../../components/layout/asideLayout.js";

// --- MAIN HOME ---
export function YoHome(isLoggedIn: boolean, container: HTMLElement): void {
  clearElement(container);

  const PAGE_NAME = "home";

  // ---------- ASIDE CONTENT ----------
  const asideContent = createAsideContent({
    title: "",
    children: [createWeatherInfoWidget()],
    showAd: true,
    page: PAGE_NAME,
    adPosition: "aside",
    adPlacement: "bottom",
    adOptions: {
      layout: "vertical",
      width: 300,
      height: 250,
      refreshInterval: 30000,
    },
  });

  // ---------- MAIN CONTENT ----------
  const mainContent: (HTMLElement | Node)[] = [
    adspace("main-top", PAGE_NAME, {
      layout: "banner",
      width: 728,
      height: 96,
      refreshInterval: 45000,
    }),
    createNavWrapper(),
    createSearchBar(),
    adspace("inbody", PAGE_NAME, {
      layout: "horizontal",
      width: 728,
      height: 140,
      refreshInterval: 50000,
    }),
    createListingTabs(),
    adspace("main-bottom", PAGE_NAME, {
      layout: "horizontal",
      width: 728,
      height: 140,
      refreshInterval: 60000,
    }),
  ];

  if (!isLoggedIn) {
    mainContent.push(createAuthForms());
  }

  // ---------- LAYOUT ----------
  const layout = createMainLayout({
    mainContent,
    asideContent,
    pageClass: "hyperlocal-home",
  });

  const fragment = document.createDocumentFragment();
  fragment.appendChild(layout);

  container.appendChild(fragment);
}
