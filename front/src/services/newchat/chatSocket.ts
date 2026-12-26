import { buildWebSocketUrl } from "../../config/envConfig.js";
import { CHAT_WS, getState } from "../../state/state.js";
import { renderMessage } from "./renderMessage.js";

export interface SocketSession {
  socket: WebSocket;
  socketRef: { current: WebSocket | null };
}

let activeSocket: WebSocket | null = null;
let activeChatKey: string | null = null;
let activeContainer: HTMLElement | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;

export function isSameActiveSession(
  chatid: string | number,
  container: HTMLElement
): boolean {
  return activeChatKey === String(chatid) && activeContainer === container;
}

export function setActiveSession(
  chatid: string | number,
  container: HTMLElement
): void {
  activeChatKey = String(chatid);
  activeContainer = container;
}

export function startChatSocket(
  chatid: string | number,
  messagesContainer: HTMLElement,
  currentUserId: string | number,
  sendButton: HTMLButtonElement
): SocketSession {
  const socket = createWebSocket(chatid);
  const socketRef: { current: WebSocket | null } = { current: socket };

  activeSocket = socket;
  setupSocketListeners(
    socket,
    messagesContainer,
    currentUserId,
    sendButton,
    chatid,
    socketRef
  );

  return { socket, socketRef };
}

export function cleanupSocketSession(): void {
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
        socket.addEventListener(
          "open",
          () => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.close();
            }
          },
          { once: true }
        );
      }
    } catch {
      // The browser may already have released the transport.
    }
    activeSocket = null;
  }
}

function createWebSocket(chatid: string | number): WebSocket {
  const baseUrl = buildWebSocketUrl(CHAT_WS, `/${encodeURIComponent(chatid)}`);
  const token = getState("token") as string | null;
  if (!token) {
    return new WebSocket(baseUrl);
  }

  const separator = baseUrl.includes("?") ? "&" : "?";
  return new WebSocket(
    `${baseUrl}${separator}access_token=${encodeURIComponent(token)}`
  );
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