import { createElement } from "../../components/createElement.js";
import Notify from "../../components/ui/Notify.js";
import { MusicAPI } from "./fetchers.js";
import { createPlaylistCard } from "./cards.js";
import { renderSongsSection } from "./sections.js";
import {
  getContentContainer,
  setMusicBackButtonVisible,
  showLoadingOverlay,
  hideLoadingOverlay,
} from "./uiHelpers.js";
import { renderCardGrid } from "./cardGrid.js";
import { Player } from "./types.js";
import Modal from "../../components/ui/Modal.js";

export function ensureToolbar(
  container: HTMLElement,
  player: Player,
  isLoggedIn: boolean
): HTMLElement {
  let toolbar = container.querySelector(".music-toolbar") as HTMLElement;
  if (toolbar) {
    return toolbar;
  }

  toolbar = createElement("div", { class: "music-toolbar" });
  container.prepend(toolbar);

  const heading = createElement("div", { class: "music-toolbar-heading" }, [
    createElement("span", { class: "music-toolbar-eyebrow" }, ["Your sound"]),
    createElement("strong", {}, ["Music Library"]),
  ]);
  toolbar.append(heading);

  const actions = createElement("nav", { class: "music-toolbar-actions", "aria-label": "Music library views" });
  toolbar.append(actions);

  const content = getContentContainer(container);

  const setActive = (active: HTMLElement) => {
    actions.querySelectorAll("button").forEach((button) => {
      button.classList.toggle("active", button === active);
      button.setAttribute("aria-current", button === active ? "page" : "false");
    });
  };

  const viewPlaylistsBtn = createElement("button", {}, ["View Playlists"]);
  viewPlaylistsBtn.addEventListener("click", async () => {
    setMusicBackButtonVisible(container, true);
    showLoadingOverlay(content, "Loading playlists...");
    const playlists = isLoggedIn ? await MusicAPI.playlists(true) : [];
    hideLoadingOverlay(content);

    content.replaceChildren();
    renderCardGrid(
      "Playlists",
      playlists,
      content,
      (pl) => createPlaylistCard(pl, container, player, isLoggedIn),
      "No playlists found."
    );
    setActive(viewPlaylistsBtn);
  });
  actions.append(viewPlaylistsBtn);

  const createPlaylistBtn = createElement("button", {}, ["Create Playlist"]) as HTMLButtonElement;
  createPlaylistBtn.addEventListener("click", async () => {
    if (!isLoggedIn) {
      Notify("Login required", { type: "info" });
      return;
    }

    const form = createElement("form", { class: "playlist-create-form" }, []) as HTMLFormElement;
    const nameInput = createElement("input", {
      type: "text",
      name: "name",
      placeholder: "Playlist name",
      required: "true",
      maxlength: "100",
    }) as HTMLInputElement;
    const submitBtn = createElement("button", { type: "submit" }, ["Create Playlist"]);
    form.append(nameInput, submitBtn);

    const modalInstance = Modal({
      title: "Create Playlist",
      content: form,
      onClose: () => {},
      autofocusSelector: "input[name='name']",
    });

    form.addEventListener("submit", async (event: Event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      if (!name) {
        Notify("Enter a playlist name", { type: "error" });
        nameInput.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Creating...";
      try {
        const res = await MusicAPI.createPlaylist({ name });
        if (res?.success) {
          MusicAPI.invalidate();
          modalInstance?.close();
          Notify("Playlist created successfully", { type: "success" });
          viewPlaylistsBtn.click();
        } else {
          Notify(res?.error || "Failed to create playlist", { type: "error" });
          submitBtn.disabled = false;
          submitBtn.textContent = "Create Playlist";
        }
      } catch {
        Notify("Failed to create playlist", { type: "error" });
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Playlist";
      }
    });
  });
  actions.append(createPlaylistBtn);

  const likesBtn = createElement("button", {}, ["Liked Songs"]);
  likesBtn.addEventListener("click", async () => {
    if (!isLoggedIn) {
      Notify("Login required", { type: "info" });
      return;
    }

    setMusicBackButtonVisible(container, true);
    showLoadingOverlay(content, "Loading liked songs...");
    const likedSongs = await MusicAPI.likedSongs();
    hideLoadingOverlay(content);

    content.replaceChildren();

    if (!likedSongs.length) {
      content.append(createElement("p", {}, ["No liked songs."]));
    } else {
      renderSongsSection("Liked Songs", likedSongs, content, player);
    }
    setActive(likesBtn);
  });
  actions.append(likesBtn);

  // Set the initial active view to "View Playlists"
  setActive(viewPlaylistsBtn);

  return toolbar;
}

export function ensureBackButton(container: HTMLElement, onClick: () => void): void {
  container.querySelector(".back-btn")?.remove();

  const backBtn = createElement("button", {
    class: "back-btn",
    type: "button",
    "aria-label": "Back to music library",
    hidden: true,
  }, ["←", createElement("span", {}, ["Back"])]) as HTMLButtonElement;

  backBtn.addEventListener("click", (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    if (backBtn.disabled) {
      return;
    }
    backBtn.disabled = true;
    try {
      onClick();
    } finally {
      backBtn.disabled = false;
    }
  });

  container.prepend(backBtn);
}
