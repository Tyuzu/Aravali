import { initializeMainTabs, activateMainTab } from "./mainTabs.js";
import { createTabStructure, activateChildTab } from "./subTabs.js";
import type { EntityType } from "./types.js";

/**
 * Displays user profile data and initializes the tab system.
 */
async function displayUserProfileData(
  isLoggedIn: boolean,
  content: HTMLElement,
  username: string
): Promise<void> {
  content.replaceChildren(); // Clear any existing content

  const contentTabs: EntityType[] = ["userhome", "place", "event", "feedpost"];
  const subcontentTabs: EntityType[] = [
    "media",
    "ticket",
    "merch",
    "review",
    "comment",
    "like",
    "favourite",
    "booking",
    "blogpost",
    "collection",
  ];

  // Initialize the main tab structure.
  const { mainTabButtons, mainTabContents } = initializeMainTabs(content);

  // Create tab structures for “Content” and “Subcontent.”
  const contentStructure = createTabStructure("Content", contentTabs, username);
  const subcontentStructure = createTabStructure("Subcontent", subcontentTabs, username);

  // Append main tab buttons and their corresponding sections.
  mainTabButtons.append(contentStructure.mainTabButton, subcontentStructure.mainTabButton);
  mainTabContents.append(contentStructure.tabSection, subcontentStructure.tabSection);

  // Set up event listeners for main tab buttons.
  const mainButtons = [contentStructure.mainTabButton, subcontentStructure.mainTabButton];
  mainButtons.forEach((btn, index) => {
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", index === 0 ? "true" : "false");
    btn.tabIndex = 0;

    const activate = () => {
      activateMainTab(index, mainTabButtons, mainTabContents);
      mainButtons.forEach((button, buttonIndex) => {
        button.setAttribute("aria-selected", buttonIndex === index ? "true" : "false");
        button.tabIndex = buttonIndex === index ? 0 : -1;
      });

      if (index === 1 && subcontentStructure.childTabs.length > 0) {
        activateChildTab(
          subcontentStructure.childTabs[0],
          subcontentStructure.tabContentContainers[0],
          username,
          subcontentTabs[0]
        );
      }
    };

    btn.addEventListener("click", activate);
    btn.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
  });

  // Activate the first main tab.
  activateMainTab(0, mainTabButtons, mainTabContents);

  // Activate the first child tab of the first main tab, if available.
  if (contentStructure.childTabs && contentStructure.childTabs.length > 0) {
    activateChildTab(
      contentStructure.childTabs[0],
      contentStructure.tabContentContainers[0],
      username,
      contentTabs[0]
    );
  } else {
    console.warn("⚠️ No child tabs available to activate.");
  }
}

export { displayUserProfileData };
