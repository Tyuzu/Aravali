import { apiFetch } from "../../api/api.js";
import { getState } from "../../state/state.js";
import type { ModeratorApplication } from "./types.js";

export type { ModeratorApplication };

export async function listModeratorApplications(status?: string): Promise<ModeratorApplication[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const response = await apiFetch<ModeratorApplication[] | null>(
    `/moderator/applications${qs}`,
    "GET"
  );
  return Array.isArray(response) ? response : [];
}

export async function approveModeratorApplication(id: string): Promise<{ message: string }> {
  return await apiFetch(`/moderator/approve/${encodeURIComponent(id)}`, "PUT");
}

export async function rejectModeratorApplication(id: string): Promise<{ message: string }> {
  return await apiFetch(`/moderator/reject/${encodeURIComponent(id)}`, "PUT");
}

export async function applyModerator(reason: string): Promise<{ message: string; id: string }> {
  const user = getState("user") as { userid?: string; id?: string } | undefined;
  return await apiFetch(`/moderator/apply`, "POST", {
    userid: user?.userid || user?.id,
    reason,
  });
}
