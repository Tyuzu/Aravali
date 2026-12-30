import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import {
  ChatState,
  pendingMap,
  renderedIdsMap,
  connectWebSocket,
  closeExistingSocket,
  getMessageContainer,
  setMessageContainer,
  mountMessage,
  PendingMessage,
  ChatMessage,
} from "./chatSocket.js";
import { throttle } from "../../utils/deutils.js";
import { merechatFetch } from "./api.js";
import { getState, setState } from "../../state/state.js";
import { t } from "./i18n.js";
import {
  uploadAttachment,
  UploadStore,
  UploadBatchReport,
} from "./uploadAttachment.js";
import { fetchUnreadChatCounts, markChatAsRead } from "./merechatsAPI.js";

/* ───────────────────────────────────────── */
/* Types & Interfaces                       */
/* ───────────────────────────────────────── */

export interface OutgoingMessagePayload {
  type: "message" | "typing";
  chatid: string | number;
  content?: string;
  clientId?: string;
}

export interface UserState {
  userid: string | number;
  [key: string]: unknown;
}

type MessageStatus = "sending" | "sent" | "failed";

interface UploadBannerController {
  el: HTMLElement;
  setUploading: (text: string, percent?: number) => void;
  setReport: (report: UploadBatchReport) => void;
  setError: (message: string) => void;
  clear: () => void;
}

let activeLoadToken = 0;

/* ───────────────────────────────────────── */
/* Conversation labels                       */
/* ───────────────────────────────────────── */

export function formatConversationTitle(
  entityType?: string,
  entityId?: string | number,
  participantName?: string
): string | undefined {
  const type = String(entityType || "")
    .trim()
    .toLowerCase();
  const id = entityId === undefined || entityId === null ? "" : String(entityId).trim();

  if (type === "farm" && id) return `Farm ${id}`;
  if (type === "baito" && id) return `Baito ${id}`;
  if (type === "worker" && id) return `Worker ${id}`;

  return participantName?.trim() || undefined;
}

/* ───────────────────────────────────────── */
/* Safe Fetch                                */
/* ───────────────────────────────────────── */

export async function safemereFetch<T = unknown>(
  url: string,
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" = "GET",
  body: string | FormData | null = null,
  options: Record<string, unknown> = {}
): Promise<T | null> {
  try {
    return await merechatFetch<T>(url, method, body, options);
  } catch {
    return null;
  }
}

/* ───────────────────────────────────────── */
/* Helpers                                   */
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

function isNearBottom(container: HTMLElement | null, threshold = 80): boolean {
  if (!container) return false;
  return container.scrollHeight - container.scrollTop - container.clientHeight <= threshold;
}

function scrollToBottom(container: HTMLElement | null, force = false): void {
  if (!container) return;
  if (force || isNearBottom(container)) {
    container.scrollTop = container.scrollHeight;
  }
}

function setMessageStatus(
  el: HTMLElement | null,
  status: MessageStatus,
  onRetry?: () => void
): void {
  if (!el) return;
  el.dataset.status = status;

  const existingRetry = el.querySelector(".chat-retry-btn");
  if (existingRetry) existingRetry.remove();

  if (status === "failed" && onRetry) {
    const retryBtn = Button({
      title: t("chat.retry") || "Retry",
      classes: "chat-retry-btn",
      type: "button",
      "aria-label": t("chat.retry") || "Retry sending message",
      events: {
        click: (e: Event) => {
          e.preventDefault();
          e.stopPropagation();
          onRetry();
        },
      },
    });
    el.append(retryBtn);
  }
}

/* ───────────────────────────────────────── */
/* Send Message (WS first with REST fallback) */
/* ───────────────────────────────────────── */

export function sendMessage(
  chatid: string | number,
  content: string,
  targetContainer: HTMLElement | null = getMessageContainer()
): void {
  const trimmed = content?.trim();
  if (!trimmed) return;

  const clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const user = getState("user") as UserState | undefined;

  const optimistic: ChatMessage = {
    messageid: clientId,
    sender: user?.userid ?? "",
    content: trimmed,
    createdAt: new Date().toISOString(),
  };

  const el = mountMessage(optimistic, { container: targetContainer }) as HTMLElement | null;
  setMessageStatus(el, "sending");

  pendingMap.set(clientId, {
    el,
    chatid,
    container: targetContainer,
  } as PendingMessage);

  // Always scroll on the user's own outbound message
  scrollToBottom(targetContainer, true);

  const ws = ChatState.getSocket();
  const payload: OutgoingMessagePayload = {
    type: "message",
    chatid,
    content: trimmed,
    clientId,
  };

  if (ws?.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
      return;
    } catch (err) {
      console.warn("WS send failed, attempting REST fallback...", err);
    }
  }

  sendMessageRESTFallback(chatid, trimmed, clientId, targetContainer);
}

async function sendMessageRESTFallback(
  chatid: string | number,
  content: string,
  clientId: string,
  targetContainer: HTMLElement | null
): Promise<void> {
  try {
    const msg = await merechatFetch<ChatMessage>(
      `/merechats/chat/${encodeURIComponent(String(chatid))}/message`,
      "POST",
      JSON.stringify({ content, clientId })
    );

    reconcilePending(chatid, clientId, msg, targetContainer);
  } catch (e) {
    console.error("REST send failed", e);
    const pending = pendingMap.get(clientId) as PendingMessage | undefined;
    const el = pending?.el instanceof HTMLElement ? pending.el : null;

    setMessageStatus(el, "failed", () => {
      el?.remove();
      pendingMap.delete(clientId);
      sendMessage(chatid, content, targetContainer);
    });
  }
}

export function reconcilePending(
  chatid: string | number,
  clientId: string,
  serverMsg: ChatMessage,
  targetContainer: HTMLElement | null = getMessageContainer()
): void {
  if (!serverMsg?.messageid) return;

  const shouldScroll = isNearBottom(targetContainer);
  const rendered = ensureRenderedSet(chatid);
  const realId = String(serverMsg.messageid);
  const pending = pendingMap.get(clientId) as PendingMessage | undefined;

  if (pending?.el instanceof HTMLElement) {
    if (pending.previewUrl && serverMsg.media) {
      serverMsg.media = serverMsg.media || {};
      serverMsg.media.url = pending.previewUrl;
      serverMsg.media.__local_preview = true;
    }

    const freshElement = mountMessage(serverMsg, { container: targetContainer }) as HTMLElement | null;
    if (freshElement) {
      setMessageStatus(freshElement, "sent");
      pending.el.replaceWith(freshElement);
    }
  } else if (!rendered.has(realId)) {
    const freshElement = mountMessage(serverMsg, { container: targetContainer }) as HTMLElement | null;
    setMessageStatus(freshElement, "sent");
  }

  rendered.add(realId);

  if (pending?.previewUrl) {
    const url = pending.previewUrl;
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Already revoked elsewhere
      }
    }, 60000);
  }

  pendingMap.delete(clientId);
  scrollToBottom(targetContainer, shouldScroll);
}

/* ───────────────────────────────────────── */
/* Load History                              */
/* ───────────────────────────────────────── */

async function loadHistory(
  chatid: string | number,
  targetContainer: HTMLElement | null,
  loadToken: number
): Promise<void> {
  if (!targetContainer) return;

  const rendered = ensureRenderedSet(chatid);
  rendered.clear();

  targetContainer.dataset.chatid = String(chatid);
  targetContainer.replaceChildren(
    createElement("div", { class: "chat-status chat-loading" }, [
      t("chat.loading") || "Loading messages…",
    ])
  );

  const msgs = await safemereFetch<ChatMessage[]>(
    `/merechats/chat/${encodeURIComponent(chatid)}/messages`
  );

  // Bail out if user switched to another chat while fetching
  if (loadToken !== activeLoadToken || targetContainer.dataset.chatid !== String(chatid)) {
    return;
  }

  if (msgs === null) {
    const retryBtn = Button({
      title: t("chat.retry") || "Retry",
      classes: "chat-retry-btn",
      type: "button",
      events: {
        click: () => {
          void loadHistory(chatid, targetContainer, loadToken);
        },
      },
    });
    targetContainer.replaceChildren(
      createElement("div", { class: "chat-status chat-error" }, [
        createElement("span", {}, [t("chat.load_failed") || "Couldn’t load messages."]),
        retryBtn,
      ])
    );
    return;
  }

  targetContainer.replaceChildren();

  if (msgs.length === 0) {
    targetContainer.append(
      createElement("div", { class: "chat-status chat-empty" }, [
        t("chat.no_messages") || "No messages yet. Say hello!",
      ])
    );
    return;
  }

  for (const m of msgs) {
    const id = String(m.messageid);
    if (!rendered.has(id)) {
      mountMessage(m, { container: targetContainer });
      rendered.add(id);
    }
  }

  scrollToBottom(targetContainer, true);
}

/* ───────────────────────────────────────── */
/* UI Rendering                              */
/* ───────────────────────────────────────── */

function buildHeader(
  chatid: string | number,
  onBack?: () => void,
  conversationTitle?: string
): HTMLElement {
  const headerChildren: HTMLElement[] = [];

  if (onBack) {
    headerChildren.push(
      Button({
        title: `← ${t("chat.back")}`,
        classes: "chat-back-button",
        type: "button",
        "aria-label": t("chat.back"),
        events: {
          click: onBack as EventListener,
        },
      })
    );
  }

  const title = conversationTitle?.trim() || String(chatid);
  headerChildren.push(
    createElement("span", { class: "chat-title" }, [`${t("chat.with")} ${title}`])
  );

  headerChildren.push(
    Button({
      title: "⛶",
      classes: "chat-fullscreen-button",
      type: "button",
      "aria-label": "Enter fullscreen",
      "aria-pressed": "false",
      events: {
        click: (event: Event) => {
          const button = event.currentTarget as HTMLButtonElement;
          const wrapper = button.closest<HTMLElement>(".chat-wrapper");
          if (!wrapper) return;

          const isFullscreen = wrapper.classList.toggle("chat-fullscreen");
          button.textContent = isFullscreen ? "⤡" : "⛶";
          button.setAttribute("aria-label", isFullscreen ? "Exit fullscreen" : "Enter fullscreen");
          button.setAttribute("aria-pressed", String(isFullscreen));

          if (!wrapper.dataset.fullscreenEscapeBound) {
            wrapper.dataset.fullscreenEscapeBound = "true";
            wrapper.addEventListener("keydown", (keyEvent: KeyboardEvent) => {
              if (keyEvent.key !== "Escape" || !wrapper.classList.contains("chat-fullscreen")) return;
              wrapper.classList.remove("chat-fullscreen");
              const fullscreenButton = wrapper.querySelector<HTMLButtonElement>(".chat-fullscreen-button");
              fullscreenButton?.setAttribute("aria-label", "Enter fullscreen");
              fullscreenButton?.setAttribute("aria-pressed", "false");
              if (fullscreenButton) fullscreenButton.textContent = "⛶";
            });
          }
        },
      },
    })
  );

  return createElement("div", { class: "chat-header" }, headerChildren) as HTMLElement;
}

function buildUploadBanner(
  loadToken: number,
  onCancelBatch?: () => void
): UploadBannerController {
  const el = createElement("div", {
    class: "chat-upload-banner",
    hidden: true,
    "aria-live": "polite",
  }) as HTMLElement;

  const isStale = (): boolean => loadToken !== activeLoadToken;

  const clear = (): void => {
    el.replaceChildren();
    el.hidden = true;
  };

  const setUploading = (text: string, percent = 0): void => {
    if (isStale()) return;

    const bar = createElement("progress", {
      max: "100",
      value: String(Math.max(0, Math.min(100, percent))),
      class: "chat-upload-progress",
    });

    const cancelBtn = onCancelBatch
      ? Button({
          title: t("chat.cancel") || "Cancel",
          type: "button",
          classes: "chat-upload-cancel",
          events: {
            click: (e: Event) => {
              e.preventDefault();
              onCancelBatch();
            },
          },
        })
      : null;

    el.replaceChildren(
      createElement("span", { class: "chat-upload-text" }, [text]),
      bar,
      ...(cancelBtn ? [cancelBtn] : [])
    );
    el.hidden = false;
  };

  const setError = (message: string): void => {
    if (isStale()) return;

    const dismissBtn = Button({
      title: t("chat.dismiss") || "Dismiss",
      type: "button",
      classes: "chat-upload-dismiss",
      events: { click: clear },
    });

    el.replaceChildren(
      createElement("span", { class: "chat-upload-error" }, [message]),
      dismissBtn
    );
    el.hidden = false;
  };

  const setReport = (report: UploadBatchReport): void => {
    if (isStale()) return;

    const nodes: HTMLElement[] = [];

    if (report.canceled) {
      nodes.push(
        createElement("div", { class: "chat-upload-note" }, [
          t("chat.upload_canceled") || "Upload canceled.",
        ])
      );
    }

    if (report.skippedCount > 0) {
      nodes.push(
        createElement("div", { class: "chat-upload-note" }, [
          `Skipped ${report.skippedCount} file(s) (images up to 10 MB only).`,
        ])
      );
    }

    for (const item of report.failed) {
      const row = createElement("div", { class: "chat-upload-failed-row" }) as HTMLElement;
      const label = createElement("span", {}, [`${item.file.name}: ${item.reason}`]);

      const retryBtn = Button({
        title: t("chat.retry") || "Retry",
        type: "button",
        classes: "chat-retry-btn",
        events: {
          click: async () => {
            if (isStale()) return;
            retryBtn.setAttribute("disabled", "true");
            try {
              await item.retry();
              row.remove();
              if (!el.querySelector(".chat-upload-failed-row")) {
                clear();
              }
            } catch {
              retryBtn.removeAttribute("disabled");
              label.textContent = `${item.file.name}: retry failed`;
            }
          },
        },
      });

      row.append(label, retryBtn);
      nodes.push(row);
    }

    if (nodes.length === 0) {
      clear();
      return;
    }

    const dismissBtn = Button({
      title: t("chat.dismiss") || "Dismiss",
      type: "button",
      classes: "chat-upload-dismiss",
      events: { click: clear },
    });

    el.replaceChildren(...nodes, dismissBtn);
    el.hidden = false;
  };

  return { el, setUploading, setReport, setError, clear };
}

function buildFooter(
  chatid: string | number,
  messages: HTMLElement,
  uploadBanner: UploadBannerController,
  loadToken: number
): HTMLElement {
  const input = createElement("input", {
    type: "text",
    placeholder: t("chat.type_message"),
    class: "chat-input",
    autocomplete: "off",
    autocapitalize: "sentences",
    enterkeyhint: "send",
  }) as HTMLInputElement;

  const fileInputId = `chat-file-${String(chatid).replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const fileInput = createElement("input", {
    id: fileInputId,
    type: "file",
    style: "display:none",
    accept: "image/*",
    multiple: "true",
  }) as HTMLInputElement;

  const uploadBtn = Button({
    title: t("chat.upload"),
    id: "",
    type: "button",
    "aria-label": t("chat.upload"),
    classes: "chat-btn chat-upload-btn",
    events: {
      click: (e: Event) => {
        e.preventDefault();
        fileInput.click();
      },
    },
  });

  fileInput.addEventListener("change", async () => {
    if (loadToken !== activeLoadToken) return;

    uploadBtn.setAttribute("disabled", "true");
    let activeFileCount = 0;

    try {
      const report = await uploadAttachment(String(chatid), fileInput, {
        onStart: (_batchId, fileCount) => {
          activeFileCount = fileCount;
          uploadBanner.setUploading(
            `Uploading ${fileCount} image${fileCount === 1 ? "" : "s"}…`,
            0
          );
        },
        onProgress: (_batchId, percent) => {
          uploadBanner.setUploading(
            `Uploading ${activeFileCount} image${activeFileCount === 1 ? "" : "s"}… ${percent}%`,
            percent
          );
        },
        onComplete: (_batchId, batchReport) => {
          if (loadToken !== activeLoadToken) return;
          uploadBanner.setReport(batchReport);
          for (const message of batchReport.messages) {
            mountMessage(message, { container: messages, forceScroll: true });
            const messageId = message.messageid ?? message.id;
            if (messageId !== undefined && messageId !== null) {
              ensureRenderedSet(chatid).add(String(messageId));
            }
          }
          if (batchReport.uploadedCount > 0 && batchReport.failed.length === 0) {
            scrollToBottom(messages, true);
          }
        },
        onError: (_batchId, message) => {
          uploadBanner.setError(message);
        },
      });

      if (report.uploadedCount === 0 && report.failed.length === 0 && report.skippedCount === 0 && !report.canceled) {
        uploadBanner.clear();
      }
    } finally {
      if (loadToken === activeLoadToken) {
        uploadBtn.removeAttribute("disabled");
      }
    }
  });

  const sendBtn = Button({
    title: t("chat.send"),
    id: "",
    "aria-label": t("chat.send"),
    classes: "chat-btn chat-send-btn",
  });
  sendBtn.type = "submit";

  const handleSend = (e?: Event): void => {
    e?.preventDefault();
    const txt = input.value.trim();
    if (!txt) return;
    sendMessage(chatid, txt, messages);
    input.value = "";
    input.focus();
  };

  input.addEventListener(
    "input",
    throttle(() => {
      const ws = ChatState.getSocket();
      if (ws?.readyState === WebSocket.OPEN && input.value.trim().length > 0) {
        const payload: OutgoingMessagePayload = { type: "typing", chatid };
        ws.send(JSON.stringify(payload));
      }
    }, 1500)
  );

  return createElement(
    "form",
    {
      class: "chat-footer",
      events: { submit: handleSend },
    },
    [uploadBtn, fileInput, input, sendBtn]
  ) as HTMLElement;
}

export async function displayOneChat(
  containerx: HTMLElement,
  chatid: string | number,
  onBack?: () => void,
  conversationTitle?: string
): Promise<void> {
  const loadToken = ++activeLoadToken;

  // Cancel any in-flight XHR uploads from a previously opened chat
  UploadStore.abortAll();

  let container = containerx.querySelector<HTMLElement>(".onechatcon");
  if (!container) {
    container = createElement("div", { class: "onechatcon" }) as HTMLElement;
    containerx.replaceChildren(container);
  }
  container.dataset.chatid = String(chatid);

  let messages = container.querySelector<HTMLElement>(".chat-messages");
  if (!messages) {
    messages = createElement("div", {
      class: "chat-messages",
      role: "log",
      "aria-live": "polite",
      dataset: { chatid: String(chatid) },
    }) as HTMLElement;
  }

  const header = buildHeader(chatid, onBack, conversationTitle);
  const uploadBanner = buildUploadBanner(loadToken, () => {
    UploadStore.abortAll();
  });
  const formFooter = buildFooter(chatid, messages, uploadBanner, loadToken);

  const existingHeader = container.querySelector(".chat-header");
  const existingBanner = container.querySelector(".chat-upload-banner");
  const existingFooter = container.querySelector(".chat-footer");

  if (existingHeader) {
    existingHeader.replaceWith(header);
  } else {
    container.prepend(header);
  }

  if (!messages.parentElement) {
    container.append(messages);
  }

  if (existingBanner) {
    existingBanner.replaceWith(uploadBanner.el);
  } else {
    container.append(uploadBanner.el);
  }

  if (existingFooter) {
    existingFooter.replaceWith(formFooter);
  } else {
    container.append(formFooter);
  }

  ChatState.setChatId(String(chatid));
  setMessageContainer(messages);

  await loadHistory(chatid, messages, loadToken);
  if (loadToken !== activeLoadToken) return;

  connectWebSocket();
  void syncUnreadBadgeAfterRead(chatid, loadToken);
}

/* ───────────────────────────────────────── */
/* Manual Close                              */
/* ───────────────────────────────────────── */

export function closeSocket(): void {
  UploadStore.abortAll();
  closeExistingSocket("manual");
}

async function syncUnreadBadgeAfterRead(
  chatid: string | number,
  loadToken: number
): Promise<void> {
  try {
    await markChatAsRead(chatid);
    if (loadToken !== activeLoadToken) return;

    const counts = await fetchUnreadChatCounts();
    if (loadToken !== activeLoadToken) return;

    const total = counts.reduce(
      (sum, item) => sum + (Number(item.count) > 0 ? Number(item.count) : 0),
      0
    );
    setState("unreadMessages", total, { persist: true });
  } catch (error) {
    console.warn("Could not synchronize unread chat count", error);
  }
}