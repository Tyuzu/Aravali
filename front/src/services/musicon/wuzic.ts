import { createElement } from "../../components/createElement.js";
import Notify from "../../components/ui/Notify.js";
import { MusicAPI } from "./fetchers.js";
import { initPlayer } from "./player.js";
import {
  getContentContainer,
  hideLoadingOverlay,
  setMusicBackButtonVisible,
  showLoadingOverlay,
} from "./uiHelpers.js";
import { ensureToolbar, ensureBackButton } from "./toolbar.js";
import { createPlaylistCard, createAlbumCard } from "./cards.js";
import { renderSongsSection } from "./sections.js";
import { renderCardGrid } from "./cardGrid.js";

let currentRenderToken = 0;

export async function displayMusic(rootContainer: HTMLElement, isLoggedIn: boolean): Promise<void> {
  if (!rootContainer) {
    return;
  }

  rootContainer.replaceChildren();

  const container = createElement("div", { class: "musicon" });
  rootContainer.appendChild(container);

  const player = initPlayer(container);
  ensureToolbar(container, player, isLoggedIn);
  const content = getContentContainer(container);
  let homeContent: Node[] = [];

  ensureBackButton(container, () => {
    if (!homeContent.length) {
      return;
    }

    content.replaceChildren(...homeContent);
    setMusicBackButtonVisible(container, false);

    const defaultView = container.querySelector(".music-toolbar-actions button");
    container.querySelectorAll(".music-toolbar-actions button").forEach((button) => {
      button.classList.toggle("active", button === defaultView);
      button.setAttribute("aria-current", button === defaultView ? "page" : "false");
    });
  });

  const renderToken = ++currentRenderToken;

  showLoadingOverlay(content, "Loading music...");

  try {
    const artistID = "zJbQfaZ7pyoq";

    const [playlists, albums, recommended, _recommendedAlbums, artistSongs, personalized] =
      await Promise.all([
        isLoggedIn ? MusicAPI.playlists() : [],
        MusicAPI.albums(),
        MusicAPI.recommendedSongs(),
        MusicAPI.recommendedAlbums(),
        MusicAPI.artistSongs(artistID),
        isLoggedIn ? MusicAPI.personalizedRecommendations() : [],
      ]);

    if (renderToken !== currentRenderToken) {
      return;
    }

    content.replaceChildren();

    if (artistSongs.length) {
      renderSongsSection("Artist Songs", artistSongs, content, player);
    }

    if (personalized.length) {
      renderSongsSection("Because You Listened", personalized, content, player);
    }

    if (recommended.length) {
      renderSongsSection("Recommended for You", recommended, content, player);
    }

    renderCardGrid("Your Playlists", playlists, content, (pl) =>
      createPlaylistCard(pl, container, player, isLoggedIn)
    );

    renderCardGrid("Albums", albums, content, (a) => createAlbumCard(a, container, player));

    if (!content.children.length) {
      content.append(createElement("p", {}, ["No music available."]));
    }

    homeContent = Array.from(content.childNodes);
  } catch {
    content.replaceChildren(createElement("p", {}, ["Error loading music."]));
    Notify("Failed to load music", { type: "error" });
  } finally {
    hideLoadingOverlay(content);
  }
}
