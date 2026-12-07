import "../../../css/inistyles/postpage.css";
import { displayPost } from "../../services/posts/postDisplay.js";
import { resolveRouteParam } from "../../utils/routeParams.js";

export async function Post(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  const resolved = resolveRouteParam(params, "postid");
  await displayPost(isLoggedIn, resolved, contentContainer);
}
