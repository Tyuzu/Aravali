import { createElement } from "../../components/createElement.js";
import { closeExistingSocket } from "./chatSocket.js";
import { t } from "./i18n.js";
import { safemereFetch, displayOneChat, formatConversationTitle } from "./onechat.js";
import { renderSharedChatList } from "../chat/sharedChatList.js";
import { fetchUserMeta } from "../../utils/usersMeta.js";
import { getState } from "../../state/state.js";

/* ───────────────────────────────────────── */
/* Types & Interfaces                       */
/* ───────────────────────────────────────── */

export interface ChatMessageSummary {
  text?: string;
  timestamp?: string | number;
  [key: string]: unknown;
}

export interface ChatItem {
  chatid: string | number;
  participants?: (string | number)[];
  lastMessage?: ChatMessageSummary;
  participantName?: string;
  conversationTitle?: string;
  entitytype?: string;
  entityid?: string | number;
  [key: string]: unknown;
}

type UserStateValue =
  | { userid?: string | number; id?: string | number }
  | string
  | number
  | null
  | undefined;

/* ───────────────────────────────────────── */
/* Helpers                                   */
/* ───────────────────────────────────────── */

function resolveCurrentUserId(): string {
  const user = getState("user") as UserStateValue;
  if (typeof user === "object" && user !== null) {
    const raw = user.userid ?? user.id ?? "";
    return String(raw).trim();
  }
  return user === undefined || user === null ? "" : String(user).trim();
}

function isValidChatId(chatId: unknown): chatId is string | number {
  if (chatId === undefined || chatId === null) return false;
  return String(chatId).trim().length > 0;
}

function resetOpenChatClasses(contentContainer: HTMLElement, chatView: HTMLElement): void {
  chatView.closest(".chat-wrapper")?.classList.remove("show-chat", "chat-fullscreen");
  contentContainer.classList.remove("has-open-chat");
}

/* ───────────────────────────────────────── */
/* Main View Renderer                        */
/* ───────────────────────────────────────── */

export async function displayChats(
  contentContainer: HTMLElement,
  isLoggedIn: boolean
): Promise<void> {
  contentContainer.classList.add("chats-view-wrapper");

  await renderSharedChatList({
    container: contentContainer,
    isLoggedIn,
    loginText: t("chat.login_prompt"),
    emptyText: t("chat.no_chats"),
    fetchChats: async (): Promise<ChatItem[]> => {
      const chats = (await safemereFetch<ChatItem[]>("/merechats/all?skip=0&limit=20")) || [];
      const currentUser = resolveCurrentUserId();

      const participantIds = Array.from(
        new Set(
          chats
            .flatMap((chat) =>
              (Array.isArray(chat.participants) ? chat.participants : []).filter(
                (participant) =>
                  participant !== undefined &&
                  participant !== null &&
                  String(participant).trim() !== "" &&
                  String(participant).trim() !== currentUser
              )
            )
            .map((id) => String(id).trim())
        )
      );

      const meta = participantIds.length > 0 ? await fetchUserMeta(participantIds) : {};

      return chats.map((chat) => {
        const participants = Array.isArray(chat.participants) ? chat.participants : [];
        const otherParticipants = participants
          .map((p) => String(p).trim())
          .filter((p) => p !== "" && p !== currentUser);

        const primaryOtherId = otherParticipants[0];
        const data = primaryOtherId ? meta[primaryOtherId] : undefined;
        const participantName = data?.name?.trim() || data?.username?.trim() || undefined;

        const fallbackTitle =
          otherParticipants.length > 1 && !chat.entitytype
            ? otherParticipants.map((id) => meta[id]?.name?.trim() || meta[id]?.username?.trim() || id).join(", ")
            : participantName;

        return {
          ...chat,
          participantName,
          conversationTitle: formatConversationTitle(
            chat.entitytype,
            chat.entityid,
            fallbackTitle
          ),
        };
      });
    },
    renderChat: async (chatView: HTMLElement, chat: ChatItem): Promise<void> => {
      const chatId = chat?.chatid;
      if (!isValidChatId(chatId)) {
        console.warn("Skipping renderChat: missing or invalid chatid", chat);
        return;
      }

      closeExistingSocket("switch");

      const chatBody = createElement("div", { class: "chat-body" }) as HTMLElement;

      const handleBack = (): void => {
        closeExistingSocket("back");
        chatView.replaceChildren();
        resetOpenChatClasses(contentContainer, chatView);
      };

      chatView.replaceChildren(chatBody);
      contentContainer.classList.add("has-open-chat");

      try {
        await displayOneChat(chatBody, chatId, handleBack, chat.conversationTitle);
      } catch (error) {
        console.error("Failed to open chat", chatId, error);
        closeExistingSocket("error");
        resetOpenChatClasses(contentContainer, chatView);
        chatView.replaceChildren(
          createElement("div", { class: "chat-status chat-error" }, [
            t("chat.load_failed") || "Couldn’t open conversation.",
          ])
        );
      }
    },
    getChatId: (chat: ChatItem): string | number => chat?.chatid,
    getOtherUser: (chat: ChatItem, currentUser: string | number): string => {
      if (chat.conversationTitle) {
        return chat.conversationTitle;
      }

      const currentKey = String(currentUser ?? "").trim();
      const participants = Array.isArray(chat?.participants) ? chat.participants : [];

      return (
        participants
          .map((p) => String(p).trim())
          .filter((p) => p !== "" && p !== currentKey)
          .join(", ") || t("chat.unknown")
      );
    },
    getLastMessage: (chat: ChatItem): string =>
      chat?.lastMessage?.text?.trim() || t("chat.no_messages"),
    getTimestamp: (chat: ChatItem): string | number | undefined => chat?.lastMessage?.timestamp,
  });
}