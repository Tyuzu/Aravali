// albumsAndEventsTab.ts

import {
  getAlbums,
  getArtistSongs,
  getMerch,
  getEvents,
  createEvent,
  createAlbum,
  addSongToAlbum,
  removeSongFromAlbum,
  addArtistToEvent,
} from "./api.js";
import { displayMerchandise } from "../merch/merchUI.js";
import { createElement } from "../../components/createElement.js";
import Modal from "../../components/ui/Modal.js";
import Button from "../../components/base/Button.js";
import { navigate } from "../../routes/navigate.js";
import Notify from "../../components/ui/Notify.js";
import { MusicAPI } from "../musicon/fetchers.js";
import {
  FormGroupConfig,
  createFormGroup,
  validateFormControls,
  type CustomInputElement,
} from "../../components/form/createFormGroupEnhanced.js";

// ---------------------------------
// INTERFACES & TYPES
// ---------------------------------

export interface Album {
  albumid?: string | number;
  artistid?: string | number;
  title?: string;
  releaseDate?: string;
  description?: string;
  published?: boolean;
  songs?: string[];
  [key: string]: unknown;
}

export interface ArtistEvent {
  eventid?: string | number;
  title?: string;
  date?: string;
  venue?: string;
  city?: string;
  country?: string;
  [key: string]: unknown;
}

interface EventFieldConfig {
  type: "text" | "date" | "url";
  name: string;
  label?: string;
  placeholder?: string;
  required?: boolean;
  validator?: FormGroupConfig["validator"];
  validationTrigger?: FormGroupConfig["validationTrigger"];
}

interface AlbumSong {
  songid?: string | number;
  title?: string;
  genre?: string;
  duration?: string;
}

export async function renderAlbumsTab(
  artistID: string | number,
  isCreator: boolean
): Promise<HTMLElement> {
  const container = createElement("div", { class: "albums-container" }, []) as HTMLElement;

  const header = createElement("div", { class: "albums-header" }, [
    createElement("p", {}, [createElement("strong", {}, ["🎶 Albums"])]),
  ]);

  if (isCreator) {
    const addAlbumBtn = Button(
      "+ Add Album",
      "",
      { click: () => openAlbumModal(artistID, container) },
      "action-btn buttonx add-album-btn"
    ) as HTMLElement;
    header.append(addAlbumBtn);
  }

  container.append(header);

  let albums: Album[] = [];
  try {
    albums = (await getAlbums(artistID)) as Album[];
  } catch {
    container.append(createElement("p", { class: "albums-empty" }, ["Error loading albums."]));
    return container;
  }

  const visibleAlbums = albums.filter((album) => album.published || isCreator);
  if (!visibleAlbums.length) {
    container.append(createElement("p", { class: "albums-empty" }, ["No albums available."]));
    return container;
  }

  const listWrapper = createElement("div", { class: "albums-wrapper" }, []) as HTMLElement;

  visibleAlbums.forEach((album) => {
    const title = createElement("h3", {}, [album.title || "Untitled Album"]);
    const release = createElement("p", { class: "album-release" }, [
      createElement("strong", {}, ["Release:"]),
      " ",
      album.releaseDate || "Not set",
    ]);
    const desc = createElement("p", { class: "album-description" }, [
      album.description || "",
    ]);

    const status = isCreator
      ? createElement("span", { class: `album-status ${album.published ? "published" : "draft"}` }, [
          album.published ? "Published" : "Draft",
        ])
      : null;

    const blockChildren: HTMLElement[] = [
      status || createElement("span", { class: "album-status published" }, ["Album"]),
      title,
      release,
      desc,
    ];

    const songCount = Array.isArray(album.songs) ? album.songs.length : 0;
    blockChildren.push(createElement("p", { class: "album-song-count" }, [`${songCount} ${songCount === 1 ? "song" : "songs"}`]));

    if (isCreator && album.albumid !== undefined) {
      const manageBtn = Button(
        "Manage Songs",
        "button",
        { click: () => openAlbumSongsModal(artistID, album, container) },
        "album-manage-songs-btn"
      ) as HTMLElement;
      blockChildren.push(manageBtn);
    }

    const block = createElement("article", {
      class: "album-block",
      role: "button",
      tabindex: "0",
      "aria-label": `View ${album.title || "Untitled Album"}`,
    }, blockChildren);

    const openAlbum = () => {
      if (album.albumid !== undefined) {
        openAlbumViewModal(album);
      }
    };
    block.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest("button, a, input, label")) {
        return;
      }
      openAlbum();
    });
    block.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openAlbum();
      }
    });

    listWrapper.append(block);
  });

  container.append(listWrapper);
  return container;
}

export async function renderMerchTab(
  container: HTMLElement,
  artistID: string | number,
  isCreator: boolean,
  isLoggedIn: boolean
): Promise<void> {
  try {
    const merchItems = (await getMerch(artistID))?.data ?? [];

    const holder = createElement("div", { id: "edittabs" }, []) as HTMLElement;
    container.append(holder);

    // displayMerchandise signature: (container, entityType, eventId, isCreator, isLoggedIn, merchData)
    displayMerchandise(container, "artist", artistID, isCreator, isLoggedIn, merchItems);
  } catch {
    const msg = createElement("p", {}, ["Error loading merch."]);
    container.replaceChildren(msg);
  }
}

export async function renderEventsTab(
  container: HTMLElement,
  artistID: string | number,
  isCreator: boolean
): Promise<void> {
  try {
    const events = (await getEvents(artistID)) as ArtistEvent[];
    container.replaceChildren();

    if (isCreator) {
      const createEventBtn = Button(
        "Create New Event",
        "",
        {
          click: () => openEventModal(artistID, container),
        },
        "action-btn buttonx"
      ) as HTMLElement;

      const addArtistToEventBtn = Button(
        "Add Artist to an Event",
        "",
        {
          click: () => openAddToEventModal(artistID),
        },
        "action-btn buttonx"
      ) as HTMLElement;

      container.append(createEventBtn, addArtistToEventBtn);
    }

    if (!events || events.length === 0) {
      container.append(createElement("p", {}, ["No upcoming events."]));
      return;
    }

    const ul = createElement("ul", {}, []) as HTMLElement;

    events.forEach((eventx) => {
      const btn = eventx.eventid
        ? Button("View Event", "", { click: () => navigate(`/event/${eventx.eventid}`) })
        : createElement("span", {}, [""]);

      const li = createElement("li", {}, [
        createElement("strong", {}, [eventx.title || ""]),
        createElement("br"),
        `${eventx.date || ""} at ${eventx.venue || ""} — ${eventx.city || ""}, ${eventx.country || ""}`,
        createElement("br"),
        btn,
      ]);

      ul.append(li);
    });

    container.append(ul);
  } catch {
    container.append(createElement("p", {}, ["Error loading events."]));
  }
}

// EVENT CREATION MODAL
// EVENT CREATION MODAL
function openEventModal(artistID: string | number, eventsContainer: HTMLElement): void {
  const form = createElement("form", {
    class: "event-form create-section",
    novalidate: "true",
  }) as HTMLFormElement;

  const fields: EventFieldConfig[] = [
    { type: "text", name: "title", label: "Event Title", placeholder: "Event Title", required: true },
    { type: "date", name: "date", label: "Date", required: true },
    { type: "text", name: "venue", label: "Venue", placeholder: "Venue", required: true },
    { type: "text", name: "city", label: "City", placeholder: "City", required: true },
    { type: "text", name: "country", label: "Country", placeholder: "Country", required: true },
    {
      type: "url",
      name: "ticketUrl",
      label: "Ticket URL",
      placeholder: "https://example.com/tickets",
      required: false,
    },
  ];

  const fieldGroups = fields.map((f) =>
    createFormGroup({
      type: f.type,
      id: `event-${f.name}`,
      name: f.name,
      label: f.label ?? f.placeholder ?? f.name,
      placeholder: f.placeholder || "",
      required: Boolean(f.required),
      validationTrigger: "both",
      validator:
        f.name === "ticketUrl"
          ? (val) => {
              const raw = String(val ?? "").trim();
              if (!raw) return null;
              try {
                const parsed = new URL(raw);
                return parsed.protocol === "https:" || parsed.protocol === "http:"
                  ? null
                  : "Ticket URL must use http:// or https://.";
              } catch {
                return "Enter a valid URL (including https://).";
              }
            }
          : null,
    })
  );

  const errorBanner = createElement("div", {
    class: "form-error",
    role: "alert",
    style: "display: none; color: #d32f2f; font-size: 0.875rem; margin-top: 0.5rem;",
  }) as HTMLDivElement;

  const submitBtn = createElement("button", { type: "submit", class: "buttonx" }, [
    "Create Event",
  ]) as HTMLButtonElement;

  form.append(...fieldGroups, errorBanner, submitBtn);

  const modalInstance = Modal({
    title: "Create New Event",
    content: form,
    onClose: () => {},
    autofocusSelector: "input[name='title']",
  });

  let isSubmitting = false;

  form.addEventListener("submit", async (e: Event) => {
    e.preventDefault();
    if (isSubmitting) return;

    errorBanner.style.display = "none";
    errorBanner.textContent = "";

    const isValid = validateFormControls(form);
    if (!isValid) {
      const firstInvalid = form.querySelector<CustomInputElement>(".form-input-error");
      firstInvalid?.focus();
      return;
    }

    const formData = new FormData(form);
    const data: Record<string, string> = {};
    formData.forEach((value, key) => {
      const trimmed = String(value).trim();
      if (trimmed) data[key] = trimmed;
    });

    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "Creating...";

    try {
      await createEvent(artistID, data);
      modalInstance?.close();

      if (eventsContainer) {
        await renderEventsTab(eventsContainer, artistID, true);
      }
    } catch (err) {
      console.error("Failed to create event", err);
      errorBanner.textContent =
        err instanceof Error ? err.message : "Failed to create event. Please try again.";
      errorBanner.style.display = "block";
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "Create Event";
    }
  });
}
// ADD ARTIST TO EVENT MODAL
function openAddToEventModal(artistID: string | number): void {
  const form = createElement("form", {
    class: "event-form",
    novalidate: "true",
  }) as HTMLFormElement;

  const eventIdGroup = createFormGroup({
    type: "text",
    id: "add-artist-eventid",
    name: "eventid",
    label: "Event ID",
    placeholder: "Event ID",
    required: true,
    validationTrigger: "both",
    validator: (val) => {
      const trimmed = String(val ?? "").trim();
      if (!trimmed) return "Event ID is required.";
      if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
        return "Enter a valid Event ID.";
      }
      return null;
    },
  });

  const errorBanner = createElement("div", {
    class: "form-error",
    role: "alert",
    style: "display: none; color: #d32f2f; font-size: 0.875rem; margin-top: 0.5rem;",
  }) as HTMLDivElement;

  const submitBtn = createElement("button", { type: "submit", class: "buttonx" }, [
    "Add",
  ]) as HTMLButtonElement;

  form.append(eventIdGroup, errorBanner, submitBtn);

  const modalInstance = Modal({
    title: "Add Artist To Event",
    content: form,
    onClose: () => {},
    autofocusSelector: "input[name='eventid']",
  });

  let isSubmitting = false;

  form.addEventListener("submit", async (e: Event) => {
    e.preventDefault();
    if (isSubmitting) return;

    errorBanner.style.display = "none";
    errorBanner.textContent = "";

    if (!validateFormControls(form)) {
      const firstInvalid = form.querySelector<CustomInputElement>(".form-input-error");
      firstInvalid?.focus();
      return;
    }

    const rawEventId = String(new FormData(form).get("eventid") ?? "").trim();
    const data = { eventid: rawEventId };

    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "Adding...";

    try {
      await addArtistToEvent(artistID, data);
      modalInstance?.close();
    } catch (err) {
      console.error("Error adding artist to event", err);
      errorBanner.textContent =
        err instanceof Error ? err.message : "Failed to add artist to event. Please try again.";
      errorBanner.style.display = "block";
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "Add";
    }
  });
}

// ALBUM VIEW MODAL
function openAlbumViewModal(album: Album): void {
  const content = createElement("div", { class: "album-view-modal" }, [
    createElement("p", { class: "album-view-release" }, [
      createElement("strong", {}, ["Release:"]),
      " ",
      album.releaseDate || "Not set",
    ]),
  ]) as HTMLElement;

  if (album.description) {
    content.append(createElement("p", { class: "album-view-description" }, [album.description]));
  }

  const songList = createElement("div", { class: "album-view-songs" }, [
    createElement("p", { class: "albums-empty" }, ["Loading songs..."]),
  ]);
  content.append(songList);

  Modal({
    title: album.title || "Untitled Album",
    content,
    onClose: () => {},
  });

  void MusicAPI.albumSongs(String(album.albumid)).then((songs) => {
    songList.replaceChildren();

    if (!songs.length) {
      songList.append(createElement("p", { class: "albums-empty" }, ["No songs in this album."]));
      return;
    }

    songs.forEach((song, index) => {
      const meta = [song.genre, song.duration].filter(Boolean).join(" • ");
      const row = createElement("div", { class: "album-view-song" }, [
        createElement("span", { class: "album-view-song-number" }, [String(index + 1).padStart(2, "0")]),
        createElement("div", { class: "album-view-song-info" }, [
          createElement("strong", {}, [song.title || "Untitled"]),
          meta ? createElement("small", {}, [meta]) : createElement("small", {}, ["Song"]),
        ]),
      ]);
      songList.append(row);
    });
  }).catch(() => {
    songList.replaceChildren(createElement("p", { class: "albums-empty" }, ["Error loading album songs."]));
  });
}

// ALBUM CREATION MODAL
function openAlbumModal(artistID: string | number, albumsContainer: HTMLElement): void {
  const form = createElement("form", { class: "album-form" }, []) as HTMLFormElement;

  const titleInput = createElement("input", {
    type: "text",
    name: "title",
    placeholder: "Album title",
    required: "true",
  });
  const releaseInput = createElement("input", {
    type: "date",
    name: "releaseDate",
  });
  const descriptionInput = createElement("textarea", {
    name: "description",
    placeholder: "Album description",
    rows: "4",
  }) as HTMLTextAreaElement;

  const publishedLabel = createElement("label", { class: "album-published-field" }, []);
  const publishedInput = createElement("input", {
    type: "checkbox",
    name: "published",
  }) as HTMLInputElement;
  publishedLabel.append(publishedInput, createElement("span", {}, ["Publish album"]));

  const submitBtn = createElement("button", { type: "submit", class: "album-submit-btn" }, ["Add Album"]);
  form.append(titleInput, releaseInput, descriptionInput, publishedLabel, submitBtn);

  const modalInstance = Modal({
    title: "Add Artist Album",
    content: form,
    onClose: () => {},
    autofocusSelector: "input[name='title']",
  });

  form.addEventListener("submit", async (event: Event) => {
    event.preventDefault();
    const formData = new FormData(form);

    const submitButton = submitBtn as HTMLButtonElement;
    submitButton.disabled = true;

    try {
      await createAlbum(artistID, {
        title: String(formData.get("title") || ""),
        releaseDate: String(formData.get("releaseDate") || ""),
        description: String(formData.get("description") || ""),
        published: publishedInput.checked,
      });
      modalInstance?.close();
      Notify("Album added successfully", { type: "success" });

      const refreshed = await renderAlbumsTab(artistID, true);
      albumsContainer.replaceWith(refreshed);
    } catch (error) {
      console.error("Failed to add album", error);
      Notify("Failed to add album", { type: "error" });
      submitButton.disabled = false;
    }
  });
}

// MANAGE SONGS MODAL
function openAlbumSongsModal(
  artistID: string | number,
  album: Album,
  albumsContainer: HTMLElement
): void {
  const form = createElement("form", { class: "album-songs-form" }, []) as HTMLFormElement;
  const songList = createElement("div", { class: "album-songs-list" }, [
    createElement("p", { class: "albums-empty" }, ["Loading songs..."]),
  ]);
  const submitBtn = createElement("button", {
    type: "submit",
    class: "album-submit-btn",
  }, ["Save Album Songs"]);
  form.append(songList, submitBtn);

  const modalInstance = Modal({
    title: `Manage Songs — ${album.title || "Untitled Album"}`,
    content: form,
    onClose: () => {},
  });

  const initialSongIDs = new Set((album.songs || []).map(String));

  void getArtistSongs(artistID).then((songsResult) => {
    const songs = (songsResult as AlbumSong[]) || [];
    songList.replaceChildren();

    if (!songs.length) {
      songList.append(createElement("p", { class: "albums-empty" }, ["No artist songs available."]));
      return;
    }

    songs.forEach((song) => {
      if (song.songid === undefined || song.songid === null) return;

      const songID = String(song.songid);
      const checkbox = createElement("input", {
        type: "checkbox",
        name: "song",
        value: songID,
      }) as HTMLInputElement;
      checkbox.checked = initialSongIDs.has(songID);

      const label = createElement("label", { class: "album-song-option" }, [
        checkbox,
        createElement("span", { class: "album-song-option-title" }, [song.title || "Untitled"]),
        createElement("small", {}, [[song.genre, song.duration].filter(Boolean).join(" • ")]),
      ]);
      songList.append(label);
    });
  }).catch(() => {
    songList.replaceChildren(createElement("p", { class: "albums-empty" }, ["Error loading artist songs."]));
  });

  form.addEventListener("submit", async (event: Event) => {
    event.preventDefault();
    if (album.albumid === undefined) return;

    const selectedIDs = new Set(
      Array.from(songList.querySelectorAll<HTMLInputElement>("input[name='song']:checked"))
        .map((checkbox) => checkbox.value)
    );
    const toAdd = Array.from(selectedIDs).filter((songID) => !initialSongIDs.has(songID));
    const toRemove = Array.from(initialSongIDs).filter((songID) => !selectedIDs.has(songID));

    (submitBtn as HTMLButtonElement).disabled = true;
    try {
      await Promise.all([
        ...toAdd.map((songID) => addSongToAlbum(artistID, album.albumid!, songID)),
        ...toRemove.map((songID) => removeSongFromAlbum(artistID, album.albumid!, songID)),
      ]);
      modalInstance?.close();
      Notify("Album songs updated", { type: "success" });

      const refreshed = await renderAlbumsTab(artistID, true);
      albumsContainer.replaceWith(refreshed);
    } catch (error) {
      console.error("Failed to update album songs", error);
      Notify("Failed to update album songs", { type: "error" });
      (submitBtn as HTMLButtonElement).disabled = false;
    }
  });
}
