import "../../../css/inistyles/mecaht.css";
import "../../../css/inistyles/onechat.css";
import { displayOneChat } from "../../services/merechats/onechat.js";

export async function OneChatPage(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  const resolved = typeof params === "string"
    ? params
    : (params && (params.id || (params as any).chatid)) || "";
  contentContainer.replaceChildren();
  displayOneChat(contentContainer, String(resolved));
}
