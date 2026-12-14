import { createElement } from "../../components/createElement.js";
import Notify from "../../components/ui/Notify.js";
import { getState } from "../../state/state.js";
import { createSongRow } from "./songUI.js";
import { Song, Player } from "./types.js";

export function renderSongsSection(
  title: string,
  songs: Song[],
  container: HTMLElement,
  player: Player | null = null,
  batchSelection: Set<string> | null = null,
  loadMore: ((offset: number) => Promise<Song[]>) | null = null
): void {
  const userState = getState("user") as { userid?: string };
  const isL = Boolean(userState?.userid);
  if (!songs?.length) {
    return;
  }
  const section = createElement("div", { class: "music-section" }, [
    createElement("h3", {}, [title]),
  ]);
  const list = createElement("div", { class: "songs-table" });

  const frag = document.createDocumentFragment();
  const allSongs = songs.slice();
  songs.forEach((song, idx) =>
    frag.appendChild(createSongRow(song, idx, player, batchSelection, container, isL))
  );
  list.append(frag);
  section.append(list);

  if (typeof loadMore === "function") {
    const loadMoreBtn = createElement("button", {}, ["Load More"]) as HTMLButtonElement;
    let loading = false;
    let offset = songs.length;
    loadMoreBtn.addEventListener("click", async () => {
      if (loading) {
        return;
      }
      loading = true;
      loadMoreBtn.disabled = true;

      try {
        const moreSongs = await loadMore(offset);

        if (!moreSongs.length) {
          loadMoreBtn.remove();
          Notify("No more songs", { type: "info" });
          return;
        }

        const loadedIds = new Set(allSongs.map((song) => song.songid));
        const newSongs = moreSongs.filter((song) => {
          if (!song.songid || loadedIds.has(song.songid)) {
            return false;
          }
          loadedIds.add(song.songid);
          return true;
        });

        if (newSongs.length) {
          const frag2 = document.createDocumentFragment();
          const startIndex = allSongs.length;
          newSongs.forEach((song, i) => {
            frag2.appendChild(createSongRow(song, startIndex + i, player, batchSelection, container));
            allSongs.push(song);
          });
          list.append(frag2);

          if (player?.setQueue) {
            player.setQueue(allSongs);
          }
        }

        offset += 20;

        if (newSongs.length === 0 || moreSongs.length < 20) {
          loadMoreBtn.remove();
          Notify("No more songs", { type: "info" });
        }
      } catch (error) {
        console.error("[music] Failed to load more songs:", error);
        Notify("Failed to load more songs", { type: "error" });
      } finally {
        loading = false;
        if (loadMoreBtn.isConnected) {
          loadMoreBtn.disabled = false;
        }
      }
    });
    section.append(loadMoreBtn);
  }

  container.append(section);

  if (player?.setQueue) {
    player.setQueue(songs.slice());
  }
}
