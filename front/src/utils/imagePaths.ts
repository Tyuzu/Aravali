import { SRC_URL } from "../state/state.js";

export const EntityType = {
  DEFAULT: "default",
  ARTIST: "artist",
  BAITO: "baito",
  BLOGPOST: "blogpost",
  CHAT: "chat",
  CROP: "crop",
  EVENT: "event",
  FARM: "farm",
  FEED: "feedpost",
  LIVE: "live",
  MEDIA: "media",
  MENU: "menu",
  MERCH: "merch",
  MUSIC: "music",
  PLACE: "place",
  PRODUCT: "product",
  RECIPE: "recipe",
  REPORT: "report",
  REVIEW: "review",
  SONG: "song",
  USER: "user",
  VENDOR: "vendor",
  WORKER: "worker",
  ADVT: "advt",
} as const;

export type EntityType = (typeof EntityType)[keyof typeof EntityType];

export const PictureType = {
  STATIC: "static",
  AUDIO: "audio",
  BANNER: "banner",
  DOCUMENT: "document",
  FILE: "file",
  GALLERY: "gallery",
  MEMBER: "member",
  PHOTO: "photo",
  POSTER: "poster",
  SEATING: "seating",
  SONG: "song",
  THUMB: "thumb",
  VIDEO: "video",
} as const;

export type PictureType = (typeof PictureType)[keyof typeof PictureType];

const PictureSubfolders: Record<PictureType, string> = {
  [PictureType.STATIC]: "static",
  [PictureType.AUDIO]: "audio",
  [PictureType.BANNER]: "banner",
  [PictureType.DOCUMENT]: "docs",
  [PictureType.FILE]: "files",
  [PictureType.GALLERY]: "gallery",
  [PictureType.MEMBER]: "member",
  [PictureType.PHOTO]: "photo",
  [PictureType.POSTER]: "poster",
  [PictureType.SEATING]: "seating",
  [PictureType.SONG]: "song",
  [PictureType.THUMB]: "thumb",
  [PictureType.VIDEO]: "videos",
};

const VALID_ENTITY_TYPES = new Set<string>(Object.values(EntityType));
const VALID_PICTURE_TYPES = new Set<string>(Object.values(PictureType));

function isImageType(pictureType: PictureType): boolean {
  return (
    pictureType === PictureType.BANNER ||
    pictureType === PictureType.MEMBER ||
    pictureType === PictureType.PHOTO ||
    pictureType === PictureType.POSTER ||
    pictureType === PictureType.SEATING ||
    pictureType === PictureType.THUMB
  );
}

/**
 * Checks if a hostname points to private networks or localhost.
 */
function isLocalOrPrivateHost(host: string): boolean {
  const cleanHost = host
    .toLowerCase()
    .trim()
    .replace(/^\[|\]$/g, "")
    .replace(/%25.*$/, "");

  if (
    cleanHost === "localhost" ||
    cleanHost.endsWith(".localhost") ||
    cleanHost.endsWith(".local") ||
    cleanHost === "::1" ||
    cleanHost === "::" ||
    cleanHost === "0.0.0.0"
  ) {
    return true;
  }

  // IPv4-mapped IPv6 loopback/private addresses
  if (
    /^::ffff:(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2[0-9]|3[0-1])\.)/i.test(cleanHost)
  ) {
    return true;
  }

  if (/^127\./.test(cleanHost) || /^10\./.test(cleanHost)) {
    return true;
  }

  if (
    /^192\.168\./.test(cleanHost) ||
    /^169\.254\./.test(cleanHost) ||
    /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./.test(cleanHost) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(cleanHost)
  ) {
    return true;
  }

  if (/^(?:fc|fd|fe80:)/i.test(cleanHost)) {
    return true;
  }

  return false;
}

function isSameApplicationOrigin(targetUrl: URL, baseUrl: string): boolean {
  if (!baseUrl) {
    return false;
  }

  try {
    const fallbackOrigin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost";
    const targetOrigin = targetUrl.origin;
    const base = new URL(baseUrl, fallbackOrigin);
    return targetOrigin === base.origin;
  } catch {
    return false;
  }
}

function hasUnsafeLocalFilename(filename: string): boolean {
  if (/^(?:file:|data:|javascript:)/i.test(filename)) {
    return true;
  }

  if (
    [...filename].some((character) => {
      const code = character.charCodeAt(0);
      return (code >= 0 && code <= 31) || code === 127 || '<>:"|?*\\/'.includes(character);
    })
  ) {
    return true;
  }

  let decoded = filename;
  for (let pass = 0; pass < 2; pass += 1) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      return true;
    }
  }

  return decoded.includes("..") || decoded.includes("\\") || decoded.includes("/");
}

function hasUnsafeUploadPath(filename: string): boolean {
  let decoded = filename;
  for (let pass = 0; pass < 2; pass += 1) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      return true;
    }
  }

  if (decoded.includes("\\") || decoded.includes("..")) {
    return true;
  }

  return [...decoded].some((character) => {
    const code = character.charCodeAt(0);
    return (code >= 0 && code <= 31) || code === 127;
  });
}

/**
 * Resolves safe asset paths or converts remote URLs into proxied asset paths.
 */
export function resolveImagePath(
  entityType: EntityType | unknown,
  pictureType: PictureType | unknown,
  filename: unknown,
  fallback: string = "/assets/fallbacks.png"
): string {
  if (
    !entityType ||
    !pictureType ||
    !filename ||
    typeof filename !== "string" ||
    typeof entityType !== "string" ||
    typeof pictureType !== "string" ||
    !VALID_ENTITY_TYPES.has(entityType) ||
    !VALID_PICTURE_TYPES.has(pictureType)
  ) {
    return fallback;
  }

  const cleanFilename = filename.trim();
  const baseUrl = (SRC_URL || "").replace(/\/+$/, "");

  // Absolute HTTP(S) remote image handling.
  if (/^https?:\/\//i.test(cleanFilename)) {
    try {
      const parsedUrl = new URL(cleanFilename);

      if (parsedUrl.username || parsedUrl.password) {
        return fallback;
      }

      // URLs on the application origin are already trusted local assets.
      if (isSameApplicationOrigin(parsedUrl, baseUrl)) {
        return parsedUrl.toString();
      }

      if (isLocalOrPrivateHost(parsedUrl.hostname)) {
        return fallback;
      }

      return `${baseUrl}/proxy?url=${encodeURIComponent(parsedUrl.toString())}`;
    } catch {
      return fallback;
    }
  }

  const isUploadPath =
    cleanFilename.startsWith(`${baseUrl}/uploads/`) || cleanFilename.startsWith("/uploads/");

  if (isUploadPath) {
    if (hasUnsafeUploadPath(cleanFilename)) {
      return fallback;
    }
  } else if (hasUnsafeLocalFilename(cleanFilename)) {
    return fallback;
  }

  const validPictureType = pictureType as PictureType;
  const validEntityType = entityType as EntityType;

  if (isUploadPath) {
    if (cleanFilename.startsWith("/uploads/")) {
      return `${baseUrl}${cleanFilename}`;
    }
    return cleanFilename;
  }

  const folder = PictureSubfolders[validPictureType] || "misc";
  let finalName = cleanFilename;

  // Match backend media processing: thumbs are generated as .jpg and most
  // uploaded photos are normalized to .png when no extension exists.
  const hasExt = /\.[a-zA-Z0-9]+$/.test(finalName);
  if (!hasExt) {
    switch (validPictureType) {
      case PictureType.THUMB:
        finalName += ".jpg";
        break;
      case PictureType.PHOTO:
      case PictureType.POSTER:
      case PictureType.BANNER:
      case PictureType.MEMBER:
      case PictureType.SEATING:
        finalName += ".png";
        break;
      default:
        if (isImageType(validPictureType)) {
          finalName += ".png";
        }
        break;
    }
  }

  return `${baseUrl}/uploads/${validEntityType}/${folder}/${finalName}`;
}
