import "../../../../css/subpages/medialist.css";
import "../../../../css/subpages/media.css";
import { createElement } from "../../../components/createElement.js";
import { fetchMedia } from "../api/mediaApi.js";
import { showMediaUploadForm } from "./mediaUploadForm.js";
import {
  lazyMediaObserver,
  clear,
  groupMedia,
  createAddMediaButton,
  createMediaActions,
  confirmDelete,
} from "../mediaCommon.js";
import { resolveImagePath, PictureType, EntityType } from "../../../utils/imagePaths.js";
import Imagex from "../../../components/base/Imagex.js";
import { handleTranslationToggle } from "./translate.js";
import Sightbox from "../../../components/ui/Sightbox_zoom.js";
import LightBox from "../../../components/ui/Lightbox.js";
import { generateVideoPlayer } from "../../../components/ui/vidpopHelpers/vidpopIndexx.js";

/* ------------------------------------------------------
   Types & Interfaces
------------------------------------------------------ */
export interface MediaItem {
  mediaid: string | number;
  url: string;
  creatorid?: string | number;
  type?: string;
  mimeType?: string;
  caption?: string;
  extn?: string;
  [key: string]: unknown;
}

export type MediaType = "image" | "video" | "unknown";
export type MediaViewMode = "grid" | "list";

const VIEW_STORAGE_KEY = "media_gallery_view_mode";

/* ------------------------------------------------------
   Type Guards & Helpers
------------------------------------------------------ */
function isMediaItem(item: unknown): item is MediaItem {
  return (
    typeof item === "object" &&
    item !== null &&
    "mediaid" in item &&
    "url" in item &&
    typeof (item as MediaItem).url === "string"
  );
}

function getSavedViewMode(): MediaViewMode {
  try {
    const saved = sessionStorage.getItem(VIEW_STORAGE_KEY);
    return saved === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

function saveViewMode(mode: MediaViewMode): void {
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota / privacy-mode errors
  }
}

function getFileType(media: MediaItem): MediaType {
  const typeStr = (media?.type || "").toLowerCase();
  const mimeStr = (media?.mimeType || "").toLowerCase();
  const urlStr = media?.url || "";
  const ext = (media?.extn || "").toLowerCase();

  if (typeStr.startsWith("image")) return "image";
  if (typeStr.startsWith("video")) return "video";
  if (mimeStr.startsWith("image/")) return "image";
  if (mimeStr.startsWith("video/")) return "video";

  if (/\.(mp4|webm|ogg)$/i.test(urlStr) || [".mp4", ".webm", ".ogg"].includes(ext)) {
    return "video";
  }
  if (
    /\.(jpg|jpeg|png|gif|webp)$/i.test(urlStr) ||
    [".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(ext)
  ) {
    return "image";
  }

  return "image";
}

function cleanEmptyIds(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[id=""]').forEach((el) => el.removeAttribute("id"));
}

/* ------------------------------------------------------
   VIEW TOGGLE TOOLBAR
------------------------------------------------------ */
function createViewToggle(list: HTMLElement, initialMode: MediaViewMode): HTMLElement {
  const gridBtn = createElement(
    "button",
    {
      type: "button",
      class: "view-toggle-btn",
      "data-view": "grid",
      "aria-pressed": String(initialMode === "grid"),
      title: "Grid view",
    },
    ["⊞ Grid"]
  ) as HTMLButtonElement;

  const listBtn = createElement(
    "button",
    {
      type: "button",
      class: "view-toggle-btn",
      "data-view": "list",
      "aria-pressed": String(initialMode === "list"),
      title: "List view",
    },
    ["☰ List"]
  ) as HTMLButtonElement;

  const applyMode = (mode: MediaViewMode) => {
    list.classList.toggle("grid", mode === "grid");
    list.classList.toggle("list", mode === "list");
    list.dataset.view = mode;

    gridBtn.classList.toggle("is-active", mode === "grid");
    listBtn.classList.toggle("is-active", mode === "list");
    gridBtn.setAttribute("aria-pressed", String(mode === "grid"));
    listBtn.setAttribute("aria-pressed", String(mode === "list"));

    saveViewMode(mode);
  };

  gridBtn.addEventListener("click", () => applyMode("grid"));
  listBtn.addEventListener("click", () => applyMode("list"));

  applyMode(initialMode);

  return createElement(
    "div",
    { class: "media-view-toggle", role: "group", "aria-label": "Layout view" },
    [gridBtn, listBtn]
  );
}

/* ------------------------------------------------------
   BUILD MEDIA FRAGMENT
------------------------------------------------------ */
function buildMediaFragment(
  mediaData: MediaItem[],
  entityType: EntityType | string,
  entityId: string | number,
  isLoggedIn: boolean,
  prefix: string = "media"
): DocumentFragment {
  const frag = document.createDocumentFragment();
  const grouped: MediaItem[][] = groupMedia(mediaData);
  const items = grouped.flat();

  items.forEach((media, i) => {
    if (!media.url && !media.mediaid) {
      return;
    }

    const mediaType = getFileType(media);
    const figure = createElement("figure", {
      class: `${prefix}-item`,
      "data-id": String(media.mediaid),
    });

    const resourceName = String(media.url || media.mediaid || "");
    const baseResourceName = resourceName.includes(".")
      ? resourceName.substring(0, resourceName.lastIndexOf("."))
      : resourceName;
    const thumbFileName = `${baseResourceName}.jpg`;
    const thumbSrc = resolveImagePath(String(entityType), PictureType.THUMB, thumbFileName);

    const captionText = media.caption ?? "";
    const mediaEl = buildMediaElement(
      media,
      thumbSrc,
      baseResourceName,
      ".png",
      i,
      prefix,
      mediaType,
      String(entityType)
    );
    const caption = createElement("figcaption", { class: `${prefix}-caption` }, [captionText]);

    const translation = buildTranslationSection(captionText);
    const actions = createMediaActions(
      media,
      String(entityType),
      entityId,
      isLoggedIn,
      confirmDelete,
      prefix
    );

    const body = createElement("div", { class: `${prefix}-item-body` }, [caption]);
    if (translation) {
      body.append(...translation);
    }
    if (actions) {
      cleanEmptyIds(actions);
      body.append(actions);
    }

    figure.append(mediaEl, body);
    frag.append(figure);
  });

  return frag;
}

/* ------------------------------------------------------
   MEDIA ELEMENT BUILDER
------------------------------------------------------ */
function buildMediaElement(
  media: MediaItem,
  thumbSrc: string,
  resourceName: string,
  ext: string,
  index: number,
  prefix: string,
  type: MediaType,
  entityType: string
): HTMLElement {
  if (type === "image") {
    const fullImgSrc = resolveImagePath(
      String(entityType),
      PictureType.PHOTO,
      `${resourceName}.png`
    );

    const img = Imagex({
      "data-src": thumbSrc,
      classes: `${prefix}-img`,
      "data-index": String(index),
    });

    img.addEventListener("click", () => Sightbox(fullImgSrc || thumbSrc, "image"));
    lazyMediaObserver.observe(img);
    return img;
  }

  if (type === "video") {
    const videoSrc = resolveImagePath(
      String(entityType),
      PictureType.VIDEO,
      `${resourceName}${ext.startsWith(".") ? ext : ".mp4"}`
    );

    const img = Imagex({
      "data-src": thumbSrc,
      classes: `${prefix}-img`,
      "data-index": String(index),
    });

    lazyMediaObserver.observe(img);

    img.addEventListener("click", async () => {
      try {
        const videoPlayer = await generateVideoPlayer(
          videoSrc,
          thumbSrc,
          [],
          [],
          String(media.mediaid)
        );
        if (videoPlayer) {
          const container = createElement("div", { class: "lightbox-video-container" }, [
            videoPlayer,
          ]);
          LightBox(container);
        }
      } catch (err: unknown) {
        console.error("Video player error for LightBox:", err);
      }
    });

    return img;
  }

  return createElement("div", { class: `${prefix}-unsupported` }, [
    `Unsupported media type: ${type}`,
  ]);
}

/* ------------------------------------------------------
   TRANSLATION TOGGLE BUILDER
------------------------------------------------------ */
function buildTranslationSection(captionText: string): [HTMLElement, HTMLElement] | null {
  if (!captionText) {
    return null;
  }

  const translationBox = createElement("div", {
    class: "translation-container",
    style: "display:none;",
  });

  const toggle = createElement(
    "span",
    {
      class: "translate-toggle",
      "data-state": "original",
    },
    ["See Translation"]
  );

  toggle.addEventListener("click", async (e: MouseEvent) => {
    e.stopPropagation();
    await handleTranslationToggle(toggle, captionText, translationBox);
  });

  return [toggle, translationBox];
}

/* ------------------------------------------------------
   DISPLAY MEDIA GALLERY
------------------------------------------------------ */
export async function displayMedia(
  content: HTMLElement,
  entityType: EntityType | string,
  entityId: string | number,
  isLoggedIn: boolean
): Promise<void> {
  clear(content);

  const initialMode = getSavedViewMode();
  const wrapper = createElement("section", {
    class: "media-gallery-wrapper",
    "aria-label": "Media Gallery",
  });
  const title = createElement("h2", {}, ["Media Gallery"]);
  const status = createElement("p", { class: "loading media-status" }, ["Loading media..."]);
  const list = createElement("div", {
    class: `media-list ${initialMode}`,
    "data-view": initialMode,
  });
  const toolbar = createViewToggle(list, initialMode);

  const header = createElement("div", { class: "media-toolbar" }, [toolbar]);
  const addBtn = createAddMediaButton(
    isLoggedIn,
    String(entityType),
    entityId,
    list,
    showMediaUploadForm
  );
  if (addBtn) {
    header.append(addBtn);
  }

  wrapper.append(title, header, status, list);
  content.append(wrapper);

  try {
    const response: unknown = await fetchMedia(entityType, entityId);
    status.remove();

    if (!Array.isArray(response)) {
      wrapper.append(createElement("p", { class: "media-status" }, ["No media available."]));
      return;
    }

    const mediaData = response.filter(isMediaItem);
    if (mediaData.length === 0) {
      wrapper.append(createElement("p", { class: "media-status" }, ["No media available."]));
      return;
    }

    const frag = buildMediaFragment(mediaData, entityType, entityId, isLoggedIn, "media");
    list.append(frag);
  } catch (err: unknown) {
    console.error("Media fetch error:", err);
    status.className = "error media-status";
    status.textContent = "Failed to load media.";
  }
}