import "../../../css/subpages/tickscon.css";
import "../../../css/inistyles/eventpage.css";
import { displayEvent } from "../../services/event/eventService.js";
import { resolveRouteParam } from "../../utils/routeParams.js";

export async function Event(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  const resolved = resolveRouteParam(params, "eventid");
  await displayEvent(isLoggedIn, resolved, contentContainer);
}
