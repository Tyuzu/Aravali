import { apiFetch } from "../../api/api.js";

export interface EventFaq {
  id?: string | number;
  faqid?: string | number;
  content: string;
  title: string;
  question?: string;
  answer?: string;
  [key: string]: unknown;
}

export async function fetchEventById<T = unknown>(eventId: string | number): Promise<T> {
  return await apiFetch<T>(`/events/event/${eventId}`);
}

export async function fetchEventsPage<T = unknown>(
  page: number = 1,
  limit: number = 1000
): Promise<T> {
  return await apiFetch<T>(`/events/events?page=${page}&limit=${limit}`);
}

export async function createEventRequest<T = unknown>(formData: FormData): Promise<T> {
  return await apiFetch<T>(`/events/event`, "POST", formData);
}

export async function updateEventRequest<T = unknown>(
  eventId: string | number,
  formData: FormData
): Promise<T> {
  return await apiFetch<T>(`/events/event/${eventId}`, "PUT", formData);
}

export async function fetchEventMerch<T = unknown>(eventId: string | number): Promise<T> {
  return await apiFetch<T>(`/merch/event/${eventId}`);
}

export async function fetchFaqsForEvent(eventId: string | number): Promise<EventFaq[]> {
  const response = await apiFetch<EventFaq[] | { data?: EventFaq[] }>(`/faqs/event/${eventId}`);
  const items = Array.isArray(response)
    ? response
    : Array.isArray(response?.data)
      ? response.data
      : [];

  return items.map((faq: EventFaq) => {
    const raw = typeof faq.content === "string" ? faq.content.trim() : "";
    const lines = raw
      ? raw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
      : [];

    if (lines.length > 1) {
      return {
        ...faq,
        title: faq.title || faq.question || lines[0],
        content: lines.slice(1).join("\n") || lines[0],
      };
    }

    return {
      ...faq,
      title: faq.title || faq.question || "FAQ",
      content: raw || faq.answer || "",
    };
  });
}

export async function createFaqForEvent<T = unknown>(
  eventId: string | number,
  title: string,
  content: string
): Promise<T> {
  const faqContent = title && content ? `${title}\n${content}` : title || content || "";
  return await apiFetch<T>(`/faqs/event/${eventId}`, "POST", { content: faqContent });
}

export async function fetchLostAndFoundForEvent<T = unknown>(eventId: string | number): Promise<T> {
  return await apiFetch<T>(`/events/${eventId}/lostfound`);
}

export async function createLostAndFoundItem<T = unknown>(
  eventId: string | number,
  payload: Record<string, unknown>
): Promise<T> {
  return await apiFetch<T>(`/events/${eventId}/lostfound`, "POST", payload);
}

export default {
  fetchEventById,
  fetchEventsPage,
  createEventRequest,
  updateEventRequest,
  fetchEventMerch,
  fetchFaqsForEvent,
  createFaqForEvent,
  fetchLostAndFoundForEvent,
  createLostAndFoundItem,
};
