import { musicFetch, type HttpMethod } from "../../api/api.js";

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export async function apiRequest<T = unknown>(
  endpoint: string,
  method: HttpMethod = "GET",
  body: unknown = null
): Promise<ApiResponse<T>> {
  try {
    const res = await musicFetch<ApiResponse<T>>(endpoint, method, body);
    return res || { success: false };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Network error";
    return { success: false, error: message };
  }
}

export async function safeFetch<T = unknown>(endpoint: string): Promise<T[]> {
  const res = await apiRequest<T[]>(endpoint);
  if (res?.success && Array.isArray(res.data)) {
    return res.data;
  }
  return [];
}
