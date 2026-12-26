import { createElement } from "../../components/createElement.js";
import { setupFileUpload } from "./fileUpload.js";
import {
  setChatSoundPreference,
  resolveSoundPreference,
} from "../notifications/soundAlerts.js";
import {
  cleanupSocketSession,
  isSameActiveSession,
  setActiveSession,
  startChatSocket,
} from "./chatSocket.js";
import {
  clearContainer,
  createChatSoundControls,
  createInputRow,
  createUploadElements,
  disableInputs,
  type SoundPreference,
} from "./chatViewElements.js";

export type { SoundPreference } from "./chatViewElements.js";

let activeFullscreenCleanup: (() => void) | null = null;

export function displayNewChat(
  contentContainer: HTMLElement,
  chatid: string | number,
  isLoggedIn: boolean,
  currentUserId: string | number
): void {
  if (isSameActiveSession(chatid, contentContainer)) {
    return;
  }

  clearContainer(contentContainer);
  cleanupChat();

  const chatBox = createElement("div", {
    class: "chat-box",
  }) as HTMLElement;

  const messageSoundPreference = resolveSoundPreference({
    type: "message",
    chatId: String(chatid),
  }) as SoundPreference;
  const notificationSoundPreference = resolveSoundPreference({
    type: "notification",
    chatId: String(chatid),
  }) as SoundPreference;
  const soundControls = createChatSoundControls(
    chatid,
    messageSoundPreference,
    notificationSoundPreference,
    (toneType, tone) => {
      setChatSoundPreference(String(chatid), { [toneType]: tone });
    }
  );

  const fullscreenButton = createElement(
    "button",
    {
      type: "button",
      class: "chat-fullscreen-button",
      "aria-label": "Enter fullscreen",
      title: "Enter fullscreen",
      events: {
        click: ((event: Event) => {
          event.preventDefault();
          if (document.fullscreenElement) {
            void document.exitFullscreen();
          } else {
            void chatBox.requestFullscreen?.().catch((error: unknown) => {
              console.warn("Unable to enter chat fullscreen:", error);
            });
          }
        }) as EventListener,
      },
    },
    ["⛶"]
  );

  const updateFullscreenState = (): void => {
    const isFullscreen = document.fullscreenElement === chatBox;
    chatBox.classList.toggle("chat-fullscreen", isFullscreen);
    fullscreenButton.textContent = isFullscreen ? "×" : "⛶";
    fullscreenButton.setAttribute(
      "aria-label",
      isFullscreen ? "Exit fullscreen" : "Enter fullscreen"
    );
    fullscreenButton.title = isFullscreen ? "Exit fullscreen" : "Enter fullscreen";
  };

  document.addEventListener("fullscreenchange", updateFullscreenState);
  activeFullscreenCleanup = () => {
    document.removeEventListener("fullscreenchange", updateFullscreenState);
  };

  const headerActions = createElement(
    "div",
    {
      class: "chat-header-actions",
    },
    [soundControls, fullscreenButton]
  );

  const chatHeader = createElement("div", { class: "chat-header" }, [
    createElement(
      "button",
      {
        type: "button",
        class: "chat-back-button",
        "aria-label": "Back to conversations",
        events: {
          click: (() => {
            const wrapper = contentContainer.closest(".chat-wrapper");
            wrapper?.classList.remove("show-chat");
            contentContainer.replaceChildren();
          }) as EventListener,
        },
      },
      ["← Back"]
    ),
    createElement("strong", { class: "chat-header-title" }, ["Conversation"]),
    headerActions,
  ]);

  const messagesContainer = createElement("div", {
    id: "messages",
    class: "messages-container",
  }) as HTMLElement;

  let getSocket: () => WebSocket | null = () => null;
  const { inputRow, inputField, sendButton } = createInputRow(() => getSocket());
  const {
    fileInput,
    uploadButton,
    dropZone,
    progressBar,
    previewList,
    clearPreviews,
  } = createUploadElements();

  const upcon = createElement("div", { class: "upcon" }, [
    inputRow,
    previewList,
    createElement("div", { class: "attachment-row" }, [
      dropZone,
      fileInput,
      uploadButton,
    ]),
    progressBar,
  ]) as HTMLElement;

  if (!isLoggedIn) {
    disableInputs([inputField, sendButton, fileInput, uploadButton]);
    chatBox.append(
      createElement("div", { class: "login-warning" }, ["You are not logged in."])
    );
  }

  chatBox.append(chatHeader, messagesContainer, upcon);
  contentContainer.appendChild(chatBox);

  if (!isLoggedIn) {
    return;
  }

  const session = startChatSocket(
    chatid,
    messagesContainer,
    currentUserId,
    sendButton
  );
  getSocket = () => session.socketRef.current;

  setupFileUpload(
    fileInput,
    uploadButton,
    dropZone,
    chatid,
    progressBar,
    clearPreviews
  );
  setActiveSession(chatid, contentContainer);
}

export function cleanupChat(): void {
  cleanupSocketSession();

  if (activeFullscreenCleanup) {
    activeFullscreenCleanup();
    activeFullscreenCleanup = null;
  }

  const fullscreenEl = document.fullscreenElement;
  if (fullscreenEl instanceof HTMLElement && fullscreenEl.classList.contains("chat-box")) {
    void document.exitFullscreen();
  }
}