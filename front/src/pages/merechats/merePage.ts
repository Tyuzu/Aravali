import "../../../css/inistyles/mecaht.css";
// import "../../../css/inistyles/onechat.css";
import {
  displayOneChat,
  safemereFetch,
  formatConversationTitle,
} from "../../services/merechats/onechat.js";
import { fetchUserMeta } from "../../utils/usersMeta.js";
import { getState } from "../../state/state.js";
import { navigate } from "../../routes/navigate.js";

export async function OneChatPage(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  const resolved =
    typeof params === "string" ? params : (params && (params.id || (params as any).chatid)) || "";
  contentContainer.replaceChildren();

  const chat = await safemereFetch<{
    participants?: (string | number)[];
    entitytype?: string;
    entityid?: string | number;
  }>(`/merechats/chat/${encodeURIComponent(String(resolved))}`);

  const user = getState("user") as
    | { userid?: string | number; id?: string | number }
    | string
    | number
    | null;
  const currentUser =
    typeof user === "object" && user ? (user.userid ?? user.id ?? "") : (user ?? "");
  const otherId = (chat?.participants || []).find(
    (participant) => String(participant) !== String(currentUser)
  );

  let conversationTitle: string | undefined;
  if (otherId !== undefined) {
    const meta = await fetchUserMeta([String(otherId)]);
    const data = meta[String(otherId)];
    const participantName = data?.name?.trim() || data?.username?.trim() || undefined;
    conversationTitle = formatConversationTitle(chat?.entitytype, chat?.entityid, participantName);
  }

  await displayOneChat(
    contentContainer,
    String(resolved),
    () => navigate("/merechats"),
    conversationTitle
  );
}
