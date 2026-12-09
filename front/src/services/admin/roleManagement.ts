import { apiFetch } from "../../api/api.js";
import type { RoleApplication } from "./types.js";

export interface RoleRequestPayload {
  role: string;
  reason: string;
}

export type { RoleApplication };

export async function submitRoleRequest(
  payload: RoleRequestPayload
): Promise<{ message: string; id: string; status: string }> {
  return await apiFetch("/admin/role/request", "POST", payload);
}

export async function listMyRoleRequests(): Promise<RoleApplication[]> {
  const response = await apiFetch<RoleApplication[] | null>("/admin/role/requests/me", "GET");
  return Array.isArray(response) ? response : [];
}

export async function listRoleRequests(status?: string): Promise<RoleApplication[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const response = await apiFetch<RoleApplication[] | null>(`/admin/role/requests${qs}`, "GET");
  return Array.isArray(response) ? response : [];
}

export async function approveRoleRequest(id: string): Promise<{ message: string; role?: string }> {
  return await apiFetch(`/admin/role/requests/${encodeURIComponent(id)}/approve`, "PUT");
}

export async function rejectRoleRequest(id: string): Promise<{ message: string }> {
  return await apiFetch(`/admin/role/requests/${encodeURIComponent(id)}/reject`, "PUT");
}
