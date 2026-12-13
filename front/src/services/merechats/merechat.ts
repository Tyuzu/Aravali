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

/* ───────────────────────────────────────── */
/* Main View Renderer                        */
/* ───────────────────────────────────────── */

export async function displayChats(
  contentContainer: HTMLElement,
  isLoggedIn: boolean
): Promise<void> {
  // Add a base class to container for layout styling
  contentContainer.classList.add("chats-view-wrapper");

  await renderSharedChatList({
    container: contentContainer,
    isLoggedIn,
    loginText: t("chat.login_prompt"),
    emptyText: t("chat.no_chats"),
    fetchChats: async (): Promise<ChatItem[]> => {
      const chats = (await safemereFetch<ChatItem[]>("/merechats/all?skip=0&limit=20")) || [];
      const user = getState("user") as
        | { userid?: string | number; id?: string | number }
        | string
        | number
        | null;
      const currentUser =
        typeof user === "object" && user ? (user.userid ?? user.id ?? "") : (user ?? "");

      const participantIds = chats
        .flatMap((chat) =>
          (Array.isArray(chat.participants) ? chat.participants : []).filter(
            (participant) => String(participant) !== String(currentUser)
          )
        )
        .map(String);

      const meta = await fetchUserMeta(participantIds);

      return chats.map((chat) => {
        const otherId = (chat.participants || []).find(
          (participant) => String(participant) !== String(currentUser)
        );
        const data = otherId ? meta[String(otherId)] : undefined;
        const participantName = data?.name?.trim() || data?.username?.trim() || undefined;
        return {
          ...chat,
          participantName,
          conversationTitle: formatConversationTitle(
            chat.entitytype,
            chat.entityid,
            participantName
          ),
        };
      });
    },
    renderChat: async (chatView: HTMLElement, chat: ChatItem): Promise<void> => {
      const chatId = chat?.chatid;

      // Close active socket from previous chat session
      closeExistingSocket("switch");

      const chatBody = createElement("div", { class: "chat-body" }) as HTMLElement;

      const handleBack = (): void => {
        closeExistingSocket("back");
        chatView.replaceChildren();
        // Remove active state on mobile to reveal the list again
        chatView.closest(".chat-wrapper")?.classList.remove("show-chat");
        contentContainer.classList.remove("has-open-chat");
      };

      // Assemble chat viewport
      chatView.replaceChildren(chatBody);

      // Mark wrapper as active to trigger mobile sliding/full-screen view
      contentContainer.classList.add("has-open-chat");

      // Initialize chat connection and render messages
      await displayOneChat(chatBody, chatId, handleBack, chat.conversationTitle);
    },
    getChatId: (chat: ChatItem): string | number => chat?.chatid,
    getOtherUser: (chat: ChatItem, currentUser: string | number): string => {
      if (chat.conversationTitle) {
        return chat.conversationTitle;
      }

      const participants = Array.isArray(chat?.participants) ? chat.participants : [];

      return participants.filter((p) => p !== currentUser).join(", ") || t("chat.unknown");
    },
    getLastMessage: (chat: ChatItem): string =>
      chat?.lastMessage?.text?.trim() || t("chat.no_messages"),
    getTimestamp: (chat: ChatItem): string | number | undefined => chat?.lastMessage?.timestamp,
  });
}
