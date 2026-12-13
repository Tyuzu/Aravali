import { createElement } from "../../components/createElement.js";
import { buildWebSocketUrl } from "../../config/envConfig.js";
import { CHAT_WS, getState, setState } from "../../state/state.js";
import { renderMessage } from "./renderMessage.js";
import { setupFileUpload } from "./fileUpload.js";
import {
  playSoundAlert,
  setChatSoundPreference,
  resolveSoundPreference,
} from "../notifications/soundAlerts.js";

let activeSocket: WebSocket | null = null;
let activeChatKey: string | null = null;
let activeContainer: HTMLElement | null = null;
let activeFullscreenCleanup: (() => void) | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;

export interface SoundPreference {
  tone?: string;
}

export interface InputRowElements {
  inputRow: HTMLElement;
  inputField: HTMLInputElement;
  sendButton: HTMLButtonElement;
}

export interface UploadElements {
  fileInput: HTMLInputElement;
  uploadButton: HTMLButtonElement;
  dropZone: HTMLElement;
  progressBar: HTMLProgressElement;
}

export function displayNewChat(
  contentContainer: HTMLElement,
  chatid: string | number,
  isLoggedIn: boolean,
  currentUserId: string | number
): void {
  if (activeChatKey === String(chatid) && activeContainer === contentContainer) {
    // This chat is already active in this container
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
    notificationSoundPreference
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

  let socket: WebSocket | null = null;
  if (isLoggedIn) {
    socket = createWebSocket(chatid);
    activeSocket = socket;
  }

  const socketRef = { current: socket };

  const { inputRow, inputField, sendButton } = createInputRow(() => socketRef.current);

  const { fileInput, uploadButton, dropZone, progressBar } = createUploadElements();

  const upcon = createElement("div", { class: "upcon" }, [
    inputRow,
    createElement("div", { class: "attachment-row" }, [dropZone, fileInput, uploadButton]),
    progressBar,
  ]) as HTMLElement;

  if (!isLoggedIn) {
    disableInputs([inputField, sendButton, fileInput, uploadButton]);

    chatBox.append(createElement("div", { class: "login-warning" }, ["You are not logged in."]));
  }

  chatBox.append(chatHeader, messagesContainer, upcon);
  contentContainer.appendChild(chatBox);

  if (!isLoggedIn || !socket) {
    return;
  }

  setupSocketListeners(socket, messagesContainer, currentUserId, sendButton, chatid, socketRef);

  setupFileUpload(fileInput, uploadButton, dropZone, chatid, progressBar);

  activeChatKey = String(chatid);
  activeContainer = contentContainer;
}

export function cleanupChat(): void {
  activeChatKey = null;
  activeContainer = null;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = 0;

  if (activeSocket) {
    const socket = activeSocket;
    try {
      if (socket.readyState === WebSocket.OPEN) {
        socket.close();
      } else if (socket.readyState === WebSocket.CONNECTING) {
        socket.addEventListener("open", () => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.close();
          }
        }, { once: true });
      }
    } catch {
      // The browser may already have released the transport.
    }
    activeSocket = null;
  }

  if (activeFullscreenCleanup) {
    activeFullscreenCleanup();
    activeFullscreenCleanup = null;
  }

  activeChatKey = null;
  activeContainer = null;

  if (document.fullscreenElement?.classList.contains("chat-box")) {
    void document.exitFullscreen();
  }
}

/* ------------------ Helpers ------------------ */

function clearContainer(container: HTMLElement): void {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
}

function createInputRow(getSocket: () => WebSocket | null): InputRowElements {
  const inputField = createElement("input", {
    type: "text",
    placeholder: "Type a message…",
    id: "messageInput",
    class: "message-input",
  }) as HTMLInputElement;

  function sendMessage(): void {
    const content = inputField.value.trim();

    if (!content) {
      return;
    }

    const socket = getSocket();
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    socket.send(
      JSON.stringify({
        action: "chat",
        content,
      })
    );

    inputField.value = "";
  }

  inputField.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      sendMessage();
    }
  });

  const sendButton = createElement(
    "button",
    {
      type: "button",
      class: "send-button",
      disabled: true,
      events: {
        click: sendMessage as EventListener,
      },
    },
    ["Send"]
  ) as HTMLButtonElement;

  const inputRow = createElement("div", { class: "input-row" }, [
    inputField,
    sendButton,
  ]) as HTMLElement;

  return {
    inputRow,
    inputField,
    sendButton,
  };
}

function createChatSoundControls(
  chatid: string | number,
  messagePreference?: SoundPreference,
  notificationPreference?: SoundPreference
): HTMLElement {
  const container = createElement("details", {
    class: "chat-sound-controls",
  }) as HTMLDetailsElement;

  const summary = createElement(
    "summary",
    {
      class: "chat-sound-summary",
      "aria-label": "Chat sound settings",
    },
    ["♫", createElement("span", {}, ["Sound"])]
  );

  container.append(summary);

  const buildOptions = (currentVal?: string): HTMLElement[] => [
    createElement(
      "option",
      { value: "default", ...(currentVal === "default" && { selected: true }) },
      ["Default"]
    ) as HTMLElement,
    createElement("option", { value: "chime", ...(currentVal === "chime" && { selected: true }) }, [
      "Chime",
    ]) as HTMLElement,
    createElement("option", { value: "sharp", ...(currentVal === "sharp" && { selected: true }) }, [
      "Sharp",
    ]) as HTMLElement,
  ];

  const messageTone = createElement(
    "label",
    {
      class: "chat-sound-control",
    },
    [
      "Message tone",
      createElement(
        "select",
        {
          events: {
            change: ((e: Event) => {
              const target = e.target as HTMLSelectElement;
              setChatSoundPreference(String(chatid), {
                messageTone: target.value,
              });
            }) as EventListener,
          },
        },
        buildOptions(messagePreference?.tone)
      ),
    ]
  ) as HTMLElement;

  const notificationTone = createElement(
    "label",
    {
      class: "chat-sound-control",
    },
    [
      "Notification tone",
      createElement(
        "select",
        {
          events: {
            change: ((e: Event) => {
              const target = e.target as HTMLSelectElement;
              setChatSoundPreference(String(chatid), {
                notificationTone: target.value,
              });
            }) as EventListener,
          },
        },
        buildOptions(notificationPreference?.tone)
      ),
    ]
  ) as HTMLElement;

  const panel = createElement(
    "div",
    {
      class: "chat-sound-panel",
    },
    [messageTone, notificationTone]
  );

  container.append(panel);
  return container;
}

function createUploadElements(): UploadElements {
  const fileInput = createElement("input", {
    type: "file",
    accept: "image/*",
    class: "file-input",
    multiple: true,
  }) as HTMLInputElement;

  const uploadButton = createElement(
    "button",
    {
      type: "button",
      class: "upload-button",
    },
    ["Upload"]
  ) as HTMLButtonElement;

  const dropZone = createElement(
    "div",
    {
      class: "drop-zone",
      events: {
        click: (() => {
          fileInput.click();
        }) as EventListener,
        dragenter: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dropZone.classList.add("drag-over");
        }) as EventListener,
        dragover: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dropZone.classList.add("drag-over");
        }) as EventListener,
        dragleave: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dropZone.classList.remove("drag-over");
        }) as EventListener,
        drop: ((e: DragEvent) => {
          e.preventDefault();
          e.stopPropagation();
          dropZone.classList.remove("drag-over");

          if (e.dataTransfer && e.dataTransfer.files.length > 0) {
            fileInput.files = e.dataTransfer.files;
            fileInput.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }) as EventListener,
      },
    },
    ["Drag & drop files here or click to browse"]
  ) as HTMLElement;

  const progressBar = createElement("progress", {
    value: 0,
    max: 100,
    class: "upload-progress",
    style: {
      display: "none",
    },
  }) as HTMLProgressElement;

  return {
    fileInput,
    uploadButton,
    dropZone,
    progressBar,
  };
}

function disableInputs(elements: (HTMLInputElement | HTMLButtonElement | null)[]): void {
  elements.forEach((el) => {
    if (el) {
      el.disabled = true;
    }
  });
}

function createWebSocket(chatid: string | number): WebSocket {
  const baseUrl = buildWebSocketUrl(CHAT_WS, `/${encodeURIComponent(chatid)}`);
  const token = getState("token") as string | null;
  if (!token) {
    return new WebSocket(baseUrl);
  }

  const separator = baseUrl.includes("?") ? "&" : "?";
  return new WebSocket(`${baseUrl}${separator}access_token=${encodeURIComponent(token)}`);
}

function setupSocketListeners(
  socket: WebSocket,
  messagesContainer: HTMLElement,
  currentUserId: string | number,
  sendButton: HTMLButtonElement,
  chatid: string | number,
  socketRef: { current: WebSocket | null }
): void {
  if (!socket) {
    return;
  }

  socket.addEventListener("open", () => {
    reconnectAttempts = 0;
    socketRef.current = socket;
    sendButton.disabled = false;
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          action: "join",
          chatid,
        })
      );
    }
  });

  socket.addEventListener("message", (event: MessageEvent) => {
    let data: { action?: string; messages?: unknown[] };
    try {
      data = JSON.parse(event.data) as { action?: string; messages?: unknown[] };
    } catch (error) {
      console.error("Unable to parse WebSocket message:", error);
      return;
    }

    switch (data.action) {
      case "chat":
        void renderMessage(
          data as Parameters<typeof renderMessage>[0],
          messagesContainer,
          currentUserId,
          socket
        );
        break;
      case "history":
        (data.messages ?? []).forEach((msg: unknown) => {
          void renderMessage(
            msg as Parameters<typeof renderMessage>[0],
            messagesContainer,
            currentUserId,
            socket
          );
        });
        break;
      default:
        console.warn("Unknown socket message action:", data.action);
    }
  });

  socket.addEventListener("close", () => {
    sendButton.disabled = true;
    if (socketRef.current === socket) {
      socketRef.current = null;
    }
    if (activeSocket === socket) {
      activeSocket = null;
    }

    if (!activeChatKey || activeChatKey !== String(chatid)) {
      return;
    }

    if (reconnectAttempts >= 5) {
      console.warn("WebSocket reconnection stopped after 5 attempts.");
      return;
    }

    reconnectAttempts += 1;
    const delay = Math.min(1000 * 2 ** reconnectAttempts, 30000);
    reconnectTimer = setTimeout(() => {
      if (!activeChatKey || activeChatKey !== String(chatid)) {
        return;
      }
      const newSocket = createWebSocket(chatid);
      socketRef.current = newSocket;
      activeSocket = newSocket;
      setupSocketListeners(
        newSocket,
        messagesContainer,
        currentUserId,
        sendButton,
        chatid,
        socketRef
      );
    }, delay);
  });

  socket.addEventListener("error", (error) => {
    sendButton.disabled = true;
    console.error("WebSocket error:", error);
  });
}
