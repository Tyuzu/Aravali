import "../../../css/farmstyles/croppage.css";
import "../../../css/farmstyles/croppageform.css";
import { displayCrop } from "../../services/crops/crop/cropPage.js";
import { resolveRouteParam } from "../../utils/routeParams.js";

export async function Crop(
  isLoggedIn: boolean,
  cropID: string | Record<string, string | undefined>,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  const resolvedId = resolveRouteParam(cropID, "cropid");
  await displayCrop(contentContainer, resolvedId, isLoggedIn);
}
