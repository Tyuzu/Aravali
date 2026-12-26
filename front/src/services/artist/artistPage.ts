// displayArtist.ts

import { renderMerchTab, renderEventsTab, renderAlbumsTab } from "./artistTabs.js";
import { renderSongsTab } from "./artistSongsTab.js";
import { getArtist } from "./api.js";
import {
  createOrEditArtist,
  deleteArtistForm,
  type ExistingArtist,
} from "./createOrEditArtist.js";
import { createElement } from "../../components/createElement.js";
import { reportEntity } from "../reporting/reporting.js";
import Button from "../../components/base/Button.js";
import { toggleAction } from "../beats/toggleFollows.js";
import { getState } from "../../state/state.js";
import { persistTabs } from "../../utils/persistTabs.js";
import { resolveImagePath, EntityType, PictureType } from "../../utils/imagePaths.js";
import { updateImageWithCrop } from "../../utils/bannerEditor.js";
import Imagex from "../../components/base/Imagex.js";
import { renderPostsTab } from "./moretabs.js";
import { displayNotices } from "../notices/notices.js";
import { renderBandMembers, renderManageMembersButton, type BandMember } from "./memberManage.js";
import {
  blueskySVG,
  facebookSVG,
  instagramSVG,
  soundcloudSVG,
  spotifySVG,
  tiktokSVG,
  twitterSVG,
  xitterSVG,
  youtubeSVG,
} from "../../components/svgs/socialSVGs.js";
import { createIconButton } from "../../utils/svgIconButton.js";
import { payViaStripe } from "../pay/pay.js";
import { adspace } from "../ads/newsda.js";

/* ---------------------- TYPES & CONSTANTS ---------------------- */

export interface ArtistProfile extends ExistingArtist {
  artistid: string | number;
  creatorid?: string | number;
  subscribed?: boolean;
  issubscribed?: boolean;
  banner?: string;
  photo?: string;
  members?: BandMember[];
  socials?: Record<string, string>;
  [key: string]: unknown;
}

interface TabConfig {
  title: string;
  id: string;
  render: (container: HTMLElement) => Promise<HTMLElement | void> | HTMLElement | void;
}

const SOCIAL_ICONS: Array<[string, string]> = [
  ["instagram", instagramSVG],
  ["twitter", twitterSVG],
  ["youtube", youtubeSVG],
  ["facebook", facebookSVG],
  ["tiktok", tiktokSVG],
  ["spotify", spotifySVG],
  ["soundcloud", soundcloudSVG],
  ["bluesky", blueskySVG],
  ["x", xitterSVG],
];

const CATEGORY_TABS: Record<string, (artistID: string | number, isCreator: boolean, isLoggedIn: boolean) => TabConfig[]> = {
  singer: (id, isCreator, isLoggedIn) => [
    { title: "Songs", id: "songs", render: (c) => renderSongsTab(c, id, isCreator) },
    { title: "Merch", id: "artist-merch", render: (c) => renderMerchTab(c, id, isCreator, isLoggedIn) },
  ],
  band: (id, isCreator, isLoggedIn) => [
    { title: "Merch", id: "artist-merch", render: (c) => renderMerchTab(c, id, isCreator, isLoggedIn) },
    { title: "Songs", id: "songs", render: (c) => renderSongsTab(c, id, isCreator) },
  ],
  rapper: (id, isCreator, isLoggedIn) => [
    { title: "Tracks", id: "songs", render: (c) => renderSongsTab(c, id, isCreator) },
    { title: "Merch", id: "artist-merch", render: (c) => renderMerchTab(c, id, isCreator, isLoggedIn) },
  ],
  composer: (id, isCreator) => [
    { title: "Compositions", id: "songs", render: (c) => renderSongsTab(c, id, isCreator) },
  ],
  musician: (id, isCreator, isLoggedIn) => [
    { title: "Songs", id: "songs", render: (c) => renderSongsTab(c, id, isCreator) },
    { title: "Merch", id: "artist-merch", render: (c) => renderMerchTab(c, id, isCreator, isLoggedIn) },
  ],
  painter: (id, isCreator, isLoggedIn) => [
    { title: "Art Gallery", id: "artist-gallery", render: (c) => renderMerchTab(c, id, isCreator, isLoggedIn) },
  ],
  default: (id, isCreator, isLoggedIn) => [
    { title: "Merch", id: "artist-merch", render: (c) => renderMerchTab(c, id, isCreator, isLoggedIn) },
  ],
};

/* ---------------------- HELPERS ---------------------- */

function resolveCurrentUserId(): string {
  const userState = getState("user") as
    | { userid?: string | number; id?: string | number; userId?: string | number }
    | string
    | null;

  if (typeof userState === "string") return userState;
  return String(
    userState?.userid ?? userState?.userId ?? userState?.id ?? getState("userid") ?? ""
  );
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function getSocialIcon(platform: string): string {
  const lc = platform.toLowerCase();
  for (const [key, svg] of SOCIAL_ICONS) {
    if (lc.includes(key)) return svg;
  }
  if (lc.includes("website")) return "🌐";
  return "🔗";
}

function createEditableMediaSection(opts: {
  wrapperClass: string;
  imgId: string;
  src: string;
  alt: string;
  isCreator: boolean;
  editLabel: string;
  imageType: "banner" | "photo";
  stateKey: "banner" | "photo";
  pictureType: PictureType;
  entityId: string | number;
}): HTMLElement {
  const section = createElement("div", { class: opts.wrapperClass }) as HTMLElement;
  const img = Imagex({
    id: opts.imgId,
    src: opts.src,
    alt: opts.alt,
    classes: opts.wrapperClass,
  }) as HTMLElement;
  section.appendChild(img);

  if (opts.isCreator) {
    const editBtn = createElement("button", { type: "button", class: "edit-banner-pic" }, [
      opts.editLabel,
    ]) as HTMLButtonElement;
    editBtn.addEventListener("click", () => {
      updateImageWithCrop({
        entityType: EntityType.ARTIST,
        imageType: opts.imageType,
        stateKey: opts.stateKey,
        stateEntityKey: "artist",
        previewElementId: opts.imgId,
        pictureType: opts.pictureType,
        entityId: opts.entityId,
      });
    });
    section.appendChild(editBtn);
  }

  return section;
}

function subscribeToArtist(followBtn: HTMLButtonElement, artistId: string | number): void {
  toggleAction({
    entityId: artistId,
    entityType: "artist",
    button: followBtn,
    apiPath: "/subscribes/",
    labels: { on: "Unsubscribe", off: "Subscribe" },
    actionName: "subscribed",
  });
}

/* ---------------------- MAIN DISPLAY ---------------------- */

export async function displayArtist(
  content: HTMLElement,
  artistID: string | number,
  isLoggedIn: boolean
): Promise<void> {
  const contentContainer = createElement("div", { class: "artistpage" }) as HTMLElement;
  content.replaceChildren(contentContainer);

  try {
    const artist = (await getArtist(artistID)) as ArtistProfile | null;
    if (!artist) {
      contentContainer.replaceChildren(createElement("p", {}, ["Artist not found."]));
      return;
    }

    const currentUserId = resolveCurrentUserId();
    const isCreator = isLoggedIn && String(artist.creatorid ?? "") === currentUserId;
    const isSubscribed = Boolean(artist.subscribed ?? artist.issubscribed);
    const artistName = artist.name || "Unknown Artist";

    const photoBannerRow = createElement("div", { class: "flex hflex-sb photocon" }) as HTMLElement;
    photoBannerRow.append(
      createEditableMediaSection({
        wrapperClass: "artist-photo",
        imgId: "artist-avatar-img",
        src: resolveImagePath(EntityType.ARTIST, PictureType.THUMB, artist.photo || "") || "",
        alt: `${artistName}'s photo`,
        isCreator,
        editLabel: "Edit Photo",
        imageType: "photo",
        stateKey: "photo",
        pictureType: PictureType.PHOTO,
        entityId: artist.artistid,
      }),
      createEditableMediaSection({
        wrapperClass: "artist-banner",
        imgId: "artist-banner-img",
        src: resolveImagePath(EntityType.ARTIST, PictureType.BANNER, artist.banner || "") || "",
        alt: `Banner for ${artistName}`,
        isCreator,
        editLabel: "Edit Banner",
        imageType: "banner",
        stateKey: "banner",
        pictureType: PictureType.BANNER,
        entityId: artist.artistid,
      })
    );
    contentContainer.appendChild(photoBannerRow);

    const buttonRow = createElement("div", { class: "flex hflex hcen" }) as HTMLElement;
    const subscribeButton = Button(
      isSubscribed ? "Unsubscribe" : "Subscribe",
      "",
      { click: () => subscribeToArtist(subscribeButton as HTMLButtonElement, artist.artistid) },
      "buttonx"
    ) as HTMLButtonElement;

    const reportButton = Button(
      "Report",
      "report-btn",
      { click: () => reportEntity(String(artistID), "artist") },
      "buttonx"
    ) as HTMLElement;

    const fundBtn = Button(
      "Fund Artist",
      "fund-artist-btn",
      {
        click: async () => {
          try {
            const result = (await payViaStripe({
              paymentType: "funding",
              entityType: "artist",
              entityId: artist.artistid,
            })) as { success?: boolean } | null;

            if (!result?.success) {
              console.error("Artist funding failed or was cancelled");
            }
          } catch (err) {
            console.error("Artist funding failed:", err);
          }
        },
      },
      "buttonx secondary"
    ) as HTMLElement;

    buttonRow.append(subscribeButton, reportButton, fundBtn);
    contentContainer.appendChild(buttonRow);

    contentContainer.appendChild(
      adspace("inbody", "artist", {
        layout: "horizontal",
        width: 728,
        height: 90,
        refreshInterval: 45000,
      })
    );

    const baseTabs: TabConfig[] = [
      {
        title: "Overview",
        id: "artist-overview",
        render: (c) => renderOverviewTab(c, artist, isCreator, isLoggedIn),
      },
      {
        title: "Events",
        id: "artist-events",
        render: (c) => renderEventsTab(c, artistID, isCreator),
      },
      {
        title: "Posts",
        id: "artist-posts",
        render: (c) => renderPostsTab(c, artistID, isLoggedIn),
      },
      {
        title: "Notices",
        id: "notices-tab",
        render: (tabContainer) => displayNotices("artist", artistID, tabContainer, isCreator),
      },
    ];

    const categoryKey = artist.category?.toLowerCase() || "default";
    const extraTabsFactory = CATEGORY_TABS[categoryKey] ?? CATEGORY_TABS.default;
    const tabs = [...baseTabs, ...extraTabsFactory(artistID, isCreator, isLoggedIn)];

    persistTabs(contentContainer, tabs, `artist-tabs:${artistID}`);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    contentContainer.replaceChildren(
      createElement("p", { role: "alert" }, [`Error loading artist profile: ${msg}`])
    );
  }
}

function renderOverviewTab(
  container: HTMLElement,
  artist: ArtistProfile,
  isCreator: boolean,
  isLoggedIn: boolean
): void {
  const artistDiv = createElement("div", { class: "artist-container" }) as HTMLElement;

  if (isCreator) {
    artistDiv.appendChild(renderCreatorActions(artist, container, isLoggedIn));
  }

  artistDiv.appendChild(
    createElement("h2", { class: "artist-name" }, [artist.name || "Unknown Artist"])
  );
  artistDiv.appendChild(renderArtistDetails(artist));

  if (artist.socials && Object.keys(artist.socials).length > 0) {
    artistDiv.appendChild(renderSocialLinks(artist.socials));
  }
  if (isCreator && artist.category?.toLowerCase() === "band") {
    artistDiv.appendChild(renderManageMembersButton(artist.artistid, container));
  }
  if (artist.members && artist.members.length > 0) {
    artistDiv.appendChild(renderBandMembers({ ...artist, members: artist.members ?? [] },isCreator));
  }

  const albumsSlot = createElement("div", { class: "artist-albums-slot" }) as HTMLElement;
  artistDiv.appendChild(albumsSlot);
  container.appendChild(artistDiv);

  void renderAlbumsTab(artist.artistid, isCreator)
    .then((albumsEl) => {
      if (albumsEl && albumsSlot.isConnected) {
        albumsSlot.replaceChildren(albumsEl);
      }
    })
    .catch((err) => {
      console.error("Failed to load artist albums:", err);
    });
}

function renderArtistDetails(artist: ArtistProfile): HTMLElement {
  const detailsDiv = createElement("div", { class: "artist-details" }) as HTMLElement;

  const fields = [
    { label: "🎨 Artist Type", value: artist.category || "Unknown" },
    { label: "📖 Biography", value: artist.bio || "No biography available" },
    { label: "🎂 Date of Birth", value: artist.dob || "" },
    { label: "📍 Place", value: [artist.place, artist.country].filter(Boolean).join(", ") },
    {
      label: "🎶 Genres",
      value:
        Array.isArray(artist.genres) && artist.genres.length > 0
          ? artist.genres.join(", ")
          : "None",
    },
  ];

  for (const { label, value } of fields) {
    detailsDiv.appendChild(
      createElement("p", {}, [createElement("strong", {}, [`${label}:`]), ` ${value}`])
    );
  }

  return detailsDiv;
}

function renderSocialLinks(socials: Record<string, string>): HTMLElement {
  const links = Object.entries(socials)
    .filter(([, url]) => typeof url === "string" && isSafeHttpUrl(url))
    .map(([platform, url]) =>
      createElement(
        "a",
        {
          href: url.trim(),
          target: "_blank",
          class: "social-link",
          rel: "noopener noreferrer",
        },
        [createIconButton({ svgMarkup: getSocialIcon(platform), classSuffix: "", label: platform })]
      )
    );

  return createElement("div", { class: "socials" }, [
    createElement("p", {}, [createElement("strong", {}, ["🔗 Socials:"])]),
    ...links,
  ]) as HTMLElement;
}

function renderCreatorActions(
  artist: ArtistProfile,
  container: HTMLElement,
  isLoggedIn: boolean
): HTMLElement {
  const editContainer =
    (document.getElementById("editartist") as HTMLElement | null) ||
    (createElement("div", { class: "editform", id: "editartist" }) as HTMLElement);

  const editBtn = Button(
    "✏️ Edit Artist",
    "",
    {
      click: async () => {
        const existingArtist = (await getArtist(artist.artistid)) as ExistingArtist;
        createOrEditArtist({
          isLoggedIn,
          content: editContainer,
          mode: "edit",
          artistID: artist.artistid,
          existingArtist,
          isCreator: true,
        });
      },
    },
    "edit-artist-btn buttonx"
  ) as HTMLElement;

  const deleteBtn = Button(
    "🗑️ Request Deletion",
    "",
    { click: () => deleteArtistForm(isLoggedIn, artist.artistid, true) },
    "del-artist-btn buttonx"
  ) as HTMLElement;

  const actions: HTMLElement[] = [editBtn, deleteBtn];
  if (!editContainer.isConnected) {
    actions.push(editContainer);
  }

  return createElement("div", { class: "creator-actions" }, actions) as HTMLElement;
}