import { mereFetch } from "../../api/api.js";
import type { ApiFetchOptions } from "../../api/api.js";

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

export async function merechatFetch<T = unknown>(
  url: string,
  method: HttpMethod = "GET",
  body: string | FormData | null = null,
  options: ApiFetchOptions = {}
): Promise<T> {
  return await mereFetch<T>(url, method, body, options);
}

export async function safemereFetch<T = unknown>(
  url: string,
  method: HttpMethod = "GET",
  body: string | FormData | null = null,
  options: Record<string, unknown> = {}
): Promise<T | null> {
  try {
    return await merechatFetch<T>(url, method, body, options);
  } catch {
    return null;
  }
}

export async function fetchChats<T = unknown>(limit = 20, skip = 0): Promise<T> {
  return await merechatFetch<T>(`/merechats/all?skip=${skip}&limit=${limit}`);
}

export async function fetchChatMessages<T = unknown>(chatId: string | number): Promise<T> {
  return await merechatFetch<T>(`/merechats/chat/${encodeURIComponent(String(chatId))}/messages`);
}

export async function sendChatMessage<T = unknown>(
  chatId: string | number,
  content: string,
  clientId?: string
): Promise<T> {
  return await merechatFetch<T>(
    `/merechats/chat/${encodeURIComponent(String(chatId))}/message`,
    "POST",
    JSON.stringify({ content, clientId })
  );
}

export async function updateMessage<T = unknown>(
  messageId: string | number,
  content: string
): Promise<T> {
  return await merechatFetch<T>(
    `/merechats/messages/${encodeURIComponent(String(messageId))}`,
    "PUT",
    JSON.stringify({ content })
  );
}

export async function deleteMessage<T = unknown>(messageId: string | number): Promise<T> {
  return await merechatFetch<T>(
    `/merechats/messages/${encodeURIComponent(String(messageId))}`,
    "DELETE"
  );
}

export interface UnreadChatCount {
  chatid: string;
  count: number;
}

export async function fetchUnreadChatCounts(): Promise<UnreadChatCount[]> {
  return await merechatFetch<UnreadChatCount[]>("/merechats/messages/unread-count");
}

export async function markChatAsRead(chatId: string | number): Promise<void> {
  await merechatFetch(`/merechats/chat/${encodeURIComponent(String(chatId))}/read`, "POST");
}
