import { getState, setState, MERE_WS } from "../../state/state.js";
import { buildWebSocketUrl } from "../../config/envConfig.js";
import { renderMessage } from "./components/index.js";
import { playSoundAlert } from "../notifications/soundAlerts.js";

/* ───────────────────────────────────────── */
/* Types & Interfaces                       */
/* ───────────────────────────────────────── */

export interface MediaPayload {
  mediaId?: string;
  url?: string;
  mimeType?: string;
  type?: "video" | "image" | string;
  serverUrl?: string;
  previewUrl?: string;
  __local_preview?: boolean;
  [key: string]: unknown;
}

export interface ChatMessage {
  messageid?: string | number;
  id?: string | number;
  sender?: string | number;
  senderName?: string;
  username?: string;
  createdAt?: string;
  content?: string;
  text?: string;
  message?: string;
  chatid?: string | number;
  clientId?: string;
  media?: MediaPayload;
  pending?: boolean;
  type?: string;
  [key: string]: unknown;
}

export interface PendingMessage {
  el: HTMLElement | null;
  chatid: string | number;
  container?: HTMLElement | null;
  previewUrl?: string;
  progress?: number;
}

export interface WSPacket {
  type: "message" | "typing" | "presence" | "join" | string;
  chatid?: string | number;
  clientId?: string;
  online?: boolean;
  senderName?: string;
  username?: string;
  content?: string;
  messageid?: string | number;
  id?: string | number;
  [key: string]: unknown;
}

export interface MountMessageOptions {
  pending?: boolean;
  container?: HTMLElement | null;
  forceScroll?: boolean;
}

/* ───────────────────────────────────────── */
/* Module State                             */
/* ───────────────────────────────────────── */

export const pendingMap = new Map<string, PendingMessage>();
export const renderedIdsMap = new Map<string, Set<string>>();

let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let messageContainer: HTMLElement | null = null;
let manualCloseRequested = false;

/* ───────────────────────────────────────── */
/* ChatState Singleton                      */
/* ───────────────────────────────────────── */

export const ChatState = (() => {
  let socket: WebSocket | null = null;
  let reconnectAttempts = 0;
  let currentChatId: string | null = null;

  const clearChatEntries = (chatId?: string | null): void => {
    const target = chatId ?? currentChatId;
    if (!target) {
      return;
    }

    renderedIdsMap.delete(target);

    for (const [clientId, pending] of pendingMap.entries()) {
      if (String(pending.chatid) === target) {
        if (pending.previewUrl) {
          try {
            URL.revokeObjectURL(pending.previewUrl);
          } catch {
            // Already revoked
          }
        }
        pendingMap.delete(clientId);
      }
    }
  };

  return {
    setSocket: (ws: WebSocket | null): void => {
      socket = ws;
    },
    getSocket: (): WebSocket | null => socket,
    setReconnectAttempts: (n: number): void => {
      reconnectAttempts = n;
    },
    getReconnectAttempts: (): number => reconnectAttempts,
    incrementReconnectAttempts: (): void => {
      reconnectAttempts += 1;
    },
    resetReconnectAttempts: (): void => {
      reconnectAttempts = 0;
    },
    setChatId: (id: string | number): void => {
      const strId = String(id).trim();
      currentChatId = strId || null;
      if (!currentChatId) {
        return;
      }
      if (!renderedIdsMap.has(currentChatId)) {
        renderedIdsMap.set(currentChatId, new Set<string>());
      }
    },
    clearChatId: (id?: string | number): void => {
      const target = id !== undefined && id !== null ? String(id).trim() : currentChatId;
      clearChatEntries(target);

      if (!id || currentChatId === target) {
        currentChatId = null;
      }
    },
    getChatId: (): string | null => currentChatId,
  };
})();

/* ───────────────────────────────────────── */
/* Shared Message Container Helpers         */
/* ───────────────────────────────────────── */

export function getMessageContainer(): HTMLElement | null {
  return messageContainer;
}

export function setMessageContainer(el: HTMLElement | null): void {
  messageContainer = el;
}

/* ───────────────────────────────────────── */
/* Internal Helpers                         */
/* ───────────────────────────────────────── */

function ensureRenderedSet(chatid: string | number): Set<string> {
  const key = String(chatid);
  let set = renderedIdsMap.get(key);
  if (!set) {
    set = new Set<string>();
    renderedIdsMap.set(key, set);
  }
  return set;
}

function getRealMessageId(msg: ChatMessage | WSPacket | null | undefined): string | null {
  const raw = msg?.messageid ?? msg?.id;
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim();
  if (!str || str === "undefined" || str === "null") return null;
  return str;
}

function normalizeMessagePayload(data: ChatMessage | WSPacket): ChatMessage {
  if (!data) {
    return {};
  }
  const realId = getRealMessageId(data);
  return {
    ...data,
    messageid: realId ?? data.messageid ?? data.id,
    content: data.content || (data as ChatMessage).text || (data as ChatMessage).message || "",
  };
}

function isNearBottom(container: HTMLElement | null, threshold = 80): boolean {
  if (!container) return false;
  return container.scrollHeight - container.scrollTop - container.clientHeight <= threshold;
}

function bindNewMediaScroll(container: HTMLElement, node: HTMLElement): void {
  const images = node.querySelectorAll<HTMLImageElement>("img");
  images.forEach((img) => {
    if (!img.complete) {
      img.addEventListener(
        "load",
        () => {
          if (isNearBottom(container)) {
            container.scrollTop = container.scrollHeight;
          }
        },
        { once: true }
      );
    }
  });
}

function scrollIfAppropriate(container: HTMLElement | null, force = false): void {
  if (!container) return;
  if (force || isNearBottom(container)) {
    container.scrollTop = container.scrollHeight;
  }
}

function schedulePreviewRevoke(previewUrl?: string): void {
  if (!previewUrl) return;
  setTimeout(() => {
    try {
      URL.revokeObjectURL(previewUrl);
    } catch {
      // Already revoked elsewhere
    }
  }, 60000);
}

/* ───────────────────────────────────────── */
/* Mount Message                            */
/* ───────────────────────────────────────── */

export function mountMessage(
  msg: ChatMessage,
  {
    pending = false,
    container = getMessageContainer(),
    forceScroll = false,
  }: MountMessageOptions = {}
): HTMLElement | null {
  const targetContainer =
    container || getMessageContainer() || document.querySelector<HTMLElement>(".chat-messages");

  if (!targetContainer) {
    return null;
  }

  const normalized = normalizeMessagePayload(msg);
  const realId = getRealMessageId(normalized);
  const domId = `msg-${realId ?? crypto.randomUUID()}`;

  if (realId) {
    const existingNode = targetContainer.querySelector<HTMLElement>(`#${CSS.escape(domId)}`);
    if (existingNode) {
      return existingNode;
    }
  }

  const shouldScroll = forceScroll || isNearBottom(targetContainer);

  const node = renderMessage({
    ...normalized,
    pending,
  }) as HTMLElement;

  node.id = domId;
  node.dataset.status = pending ? "sending" : "sent";

  if (pending) {
    node.style.opacity = "0.5";
    node.setAttribute("data-pending", "1");
  }

  targetContainer.appendChild(node);
  bindNewMediaScroll(targetContainer, node);
  scrollIfAppropriate(targetContainer, shouldScroll);
  return node;
}

/* ───────────────────────────────────────── */
/* Reconcile Optimistic Message (Canonical) */
/* ───────────────────────────────────────── */

export function reconcilePending(
  chatid: string | number,
  clientId: string,
  serverMessage: ChatMessage,
  targetContainer: HTMLElement | null = getMessageContainer()
): void {
  const serverId = getRealMessageId(serverMessage);
  if (!serverId) {
    return;
  }

  const pending = pendingMap.get(clientId);
  const rendered = ensureRenderedSet(chatid);
  const normalized = normalizeMessagePayload(serverMessage);
  normalized.messageid = serverId;

  const container =
    targetContainer ||
    pending?.container ||
    getMessageContainer() ||
    document.querySelector<HTMLElement>(".chat-messages");

  const shouldScroll = isNearBottom(container);

  if (pending?.previewUrl && normalized.media) {
    normalized.media = {
      ...normalized.media,
      url: pending.previewUrl,
      __local_preview: true,
    };
  }

  if (pending?.el instanceof HTMLElement) {
    const freshEl = renderMessage({
      ...normalized,
      pending: false,
    }) as HTMLElement;
    freshEl.id = `msg-${serverId}`;
    freshEl.dataset.status = "sent";

    if (pending.el.parentNode) {
      pending.el.replaceWith(freshEl);
    } else if (container) {
      container.appendChild(freshEl);
      bindNewMediaScroll(container, freshEl);
    }
  } else if (!rendered.has(serverId)) {
    mountMessage(normalized, { container, forceScroll: shouldScroll });
  }

  rendered.add(serverId);
  schedulePreviewRevoke(pending?.previewUrl);
  pendingMap.delete(clientId);
  scrollIfAppropriate(container, shouldScroll);
}

/* ───────────────────────────────────────── */
/* WebSocket Configuration                  */
/* ───────────────────────────────────────── */

function wsUrl(): string {
  const baseUrl = buildWebSocketUrl(MERE_WS, "/ws/merechat");
  const token = getState("token") as string | null;
  if (!token) return baseUrl;
  const separator = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${separator}access_token=${encodeURIComponent(token)}`;
}

function joinChatRoom(socket: WebSocket | null, chatid: string | number | null): void {
  if (!socket || !chatid) {
    return;
  }
  if (socket.readyState === WebSocket.OPEN) {
    try {
      socket.send(
        JSON.stringify({
          type: "join",
          chatid,
        })
      );
    } catch {
      // Joining is best-effort; the socket state remains recoverable.
    }
  }
}

export function closeExistingSocket(reason = ""): void {
  const isExplicitLeave = ["switch", "back", "manual"].includes(reason);
  if (isExplicitLeave) {
    manualCloseRequested = true;
  }

  const ws = ChatState.getSocket();
  if (ws) {
    ws.onclose = null;
    ws.onerror = null;
    ws.onmessage = null;
    ws.onopen = null;
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      } else if (ws.readyState === WebSocket.CONNECTING) {
        ws.addEventListener(
          "open",
          () => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.close();
            }
          },
          { once: true }
        );
      }
    } catch {
      // Transport may already be closed.
    }
    ChatState.setSocket(null);
  }

  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (isExplicitLeave) {
    const activeChatId = ChatState.getChatId();
    ChatState.clearChatId(activeChatId || undefined);
    setMessageContainer(null);
  }

  ChatState.resetReconnectAttempts();
}

/* ───────────────────────────────────────── */
/* WebSocket Connection Manager              */
/* ───────────────────────────────────────── */

export function connectWebSocket(): void {
  manualCloseRequested = false;

  const existing = ChatState.getSocket();
  if (
    existing &&
    (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
  ) {
    const chatid = ChatState.getChatId();
    if (existing.readyState === WebSocket.OPEN) {
      joinChatRoom(existing, chatid);
    }
    return;
  }

  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  let socket: WebSocket;
  try {
    socket = new WebSocket(wsUrl());
  } catch {
    scheduleReconnect();
    return;
  }

  ChatState.setSocket(socket);

  socket.onopen = () => {
    ChatState.resetReconnectAttempts();
    const token = getState("token") as string | undefined;
    if (token) {
      socket.send(
        JSON.stringify({
          type: "presence",
          online: true,
        })
      );
    }
    const chatid = ChatState.getChatId();
    joinChatRoom(socket, chatid);
  };

  socket.onmessage = (ev: MessageEvent) => {
    let data: WSPacket;
    try {
      data = JSON.parse(ev.data as string) as WSPacket;
    } catch {
      return;
    }
    handleWSMessage(data);
  };

  socket.onerror = () => {
    // Allow close event to drive reconnect backoff.
  };

  socket.onclose = () => {
    ChatState.setSocket(null);
    if (!manualCloseRequested) {
      scheduleReconnect();
    }
  };
}

function scheduleReconnect(): void {
  if (manualCloseRequested) return;

  const attempts = ChatState.getReconnectAttempts();
  const delay = Math.min(30000, 1000 * Math.pow(2, attempts));
  ChatState.incrementReconnectAttempts();

  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
  }
  reconnectTimer = setTimeout(() => {
    if (!manualCloseRequested) {
      connectWebSocket();
    }
  }, delay);
}

/* ───────────────────────────────────────── */
/* Handle Incoming WebSocket Packets        */
/* ───────────────────────────────────────── */

function handleWSMessage(rawData: WSPacket): void {
  if (!rawData?.type) {
    return;
  }

  const data = normalizeMessagePayload(rawData);

  switch (data.type) {
    case "message": {
      const chatid = data.chatid;
      if (chatid === undefined || chatid === null || String(chatid).trim() === "") {
        return;
      }

      playSoundAlert({
        type: "message",
        chatId: String(chatid),
      });

      if (String(chatid) !== ChatState.getChatId()) {
        const unread = (getState("unreadMessages") as number) || 0;
        setState("unreadMessages", unread + 1);

        if (
          typeof Notification !== "undefined" &&
          document.visibilityState === "hidden" &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification(data.senderName || data.username || "New message", {
              body: data.content || "",
              icon: "/favicon.ico",
            });
          } catch {
            // Notifications may be blocked by browser permissions.
          }
        }
        return;
      }

      const serverId = getRealMessageId(data);
      const rendered = ensureRenderedSet(chatid);

      if (serverId) {
        try {
          const socket = ChatState.getSocket();
          socket?.send(
            JSON.stringify({
              type: "read",
              chatid,
              messageId: serverId,
            })
          );
        } catch {
          // Read acknowledgments are retryable.
        }
      }

      if (data.clientId && pendingMap.has(data.clientId)) {
        reconcilePending(chatid, data.clientId, data, getMessageContainer());
        if (serverId) {
          rendered.add(serverId);
        }
        return;
      }

      if (serverId && rendered.has(serverId)) {
        return;
      }

      const container = getMessageContainer();
      mountMessage(data, {
        container,
        forceScroll: isNearBottom(container),
      });

      if (serverId) {
        rendered.add(serverId);
      }
      break;
    }
    case "typing":
      break;
    case "presence":
      break;
    default:
      break;
  }
}

export { renderMessage };