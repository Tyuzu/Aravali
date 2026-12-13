import { getState, setState } from "../../../state/state.js";
import { updateImageWithCrop } from "../../../utils/bannerEditor.js";
import { resolveImagePath, EntityType, PictureType } from "../../../utils/imagePaths.js";
import { handleError } from "../../../utils/utils.js";
import Notify from "../../../components/ui/Notify.js";

interface UserProfile {
  userid?: string | number;
  username?: string;
  banner?: string;
}

interface BannerResponse {
  banner?: string;
  [key: string]: unknown;
}

export async function updateBanner(): Promise<boolean> {
  const profile = getState("userProfile") as UserProfile | undefined;

  if (!profile?.userid) {
    handleError("No user profile found. Cannot update banner.");
    return false;
  }

  try {
    const response = (await updateImageWithCrop({
      entityType: EntityType.USER,
      imageType: "banner",
      stateKey: "banner",
      stateEntityKey: "banner",
      previewElementId: "banner-picture-preview",
      pictureType: PictureType.BANNER,
      entityId: profile.userid,
    })) as BannerResponse | null;

    const attachments = Array.isArray(response)
      ? response
      : Array.isArray((response as unknown as { data?: unknown[] })?.data)
        ? (
            response as unknown as {
              data: Array<{ key?: string; Key?: string; filename?: string }>;
            }
          ).data
        : [];

    const banner =
      typeof (response as BannerResponse | null)?.banner === "string"
        ? (response as BannerResponse).banner
        : attachments.find((item) => (item.key || item.Key) === "banner")?.filename;

    if (!banner) {
      throw new Error("No banner returned from server.");
    }

    const currentProfile = (getState("userProfile") as UserProfile) || {};

    setState(
      {
        userProfile: {
          ...currentProfile,
          banner,
        },
      },
      true
    );

    Notify("Banner updated successfully.", { type: "success", duration: 3000, dismissible: true });

    const preview = document.getElementById("banner-picture-preview") as HTMLImageElement | null;
    if (preview) {
      const basePath = resolveImagePath(EntityType.USER, PictureType.BANNER, banner);
      const separator = basePath.includes("?") ? "&" : "?";
      preview.src = `${basePath}${separator}t=${Date.now()}`;
    }

    return true;
  } catch (err) {
    console.error("Error updating banner:", err);
    handleError("Error updating banner. Please try again.");
    return false;
  }
}
