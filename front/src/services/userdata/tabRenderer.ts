import { fetchUserProfileData } from "./api.js";
import { renderEntityData } from "./entityRenderer.js";
import Notify from "../../components/ui/Notify.js";
import type { EntityType } from "./types.js";

/** Fetch and render data only when the tab is first opened. */
async function renderTabContent(
  container: HTMLElement,
  username: string,
  entityType: EntityType
): Promise<void> {
  try {
    container.replaceChildren();
    const loading = document.createElement("div");
    loading.className = "tab-loading";
    loading.textContent = `Loading ${entityType}…`;
    container.append(loading);

    const data = await fetchUserProfileData(username, entityType);
    renderEntityData(container, data as any, entityType);
  } catch (error) {
    console.error(`Error fetching data for ${entityType}:`, error);
    Notify(`Failed to load ${entityType} data. Please try again.`, {
      type: "error",
      duration: 3000,
      dismissible: true,
    });
    container.replaceChildren();
    const errorState = document.createElement("div");
    errorState.className = "empty-state tab-error";
    errorState.textContent = `Could not load ${entityType} data.`;

    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "buttonx secondary tab-retry";
    retry.textContent = "Try again";
    retry.addEventListener("click", () => {
      delete container.dataset.loaded;
      void renderTabContent(container, username, entityType);
      container.dataset.loaded = "true";
    });

    errorState.appendChild(retry);
    container.append(errorState);
  }
}

export { renderTabContent };
