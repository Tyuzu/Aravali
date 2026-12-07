import "../../../css/inistyles/baitopage.css";
import { displayBaito } from "../../services/baitos/onebaito/baitoDisplay.js";
import { resolveRouteParam } from "../../utils/routeParams.js";

export async function Baito(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  const resolved = resolveRouteParam(params, "baitoid");
  await displayBaito(isLoggedIn, resolved, contentContainer);
}
