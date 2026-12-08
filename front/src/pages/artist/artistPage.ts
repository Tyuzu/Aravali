import "../../../css/inistyles/artistpage.css";
import "../../../css/subpages/artistsongstab.css";
import "../../../css/subpages/fanmedia.css";
import "../../../css/subpages/livpage.css";
import "../../../css/subpages/livcon.css";
import { displayArtist } from "../../services/artist/artistPage.js";
import { resolveRouteParam } from "../../utils/routeParams.js";

async function Artist(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  const resolved = resolveRouteParam(params, "artistID");
  contentContainer.replaceChildren();
  await displayArtist(contentContainer, resolved, isLoggedIn);
}

export { Artist };
