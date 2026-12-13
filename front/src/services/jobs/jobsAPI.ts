import { apiFetch } from "../../api/api.js";

export async function fetchJobsByEntity<T = unknown>(
  entityType: string,
  entityId: string | number
): Promise<T> {
  return await apiFetch(`/jobs/${entityType}/${entityId}`);
}

export async function createJob<T = unknown>(
  entityType: string,
  entityId: string | number,
  payload: Record<string, unknown>
): Promise<T> {
  return await apiFetch(`/jobs/${entityType}/${entityId}`, "POST", payload);
}

export async function fetchUserById<T = unknown>(userId: string): Promise<T> {
  return await apiFetch<T>(`/users/${userId}`, "GET");
}
