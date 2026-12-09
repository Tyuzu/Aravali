import { apiFetch } from "../../api/api.js";

// ---- Types & Interfaces ----

export interface ReportPayload {
  targetId: string;
  targetType: string;
  parentType?: string;
  parentId?: string;
  reason: string;
  notes?: string;
}

export interface AppealPayload {
  userid?: string;
  targetId: string;
  targetType: string;
  reason: string;
}

export interface ApiResponse<T = unknown> {
  status?: string;
  data?: T;
  message?: string;
  reportId?: string;
  appealId?: string;
  error?: string;
}

export interface ReportItem {
  id: string;
  reportId?: string;
  reportid?: string;
  reportedBy: string;
  targetId: string;
  targetType: string;
  parentType?: string;
  parentId?: string;
  reason: string;
  notes?: string;
  status: "pending" | "resolved" | "rejected" | string;
  reviewedBy?: string;
  reviewNotes?: string;
  notified?: boolean;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface AppealStatusItem {
  appealId?: string;
  appealid?: string;
  userid?: string;
  userId?: string;
  targetType?: string;
  targetId?: string;
  reason?: string;
  status?: "pending" | "approved" | "denied" | string;
  reviewedBy?: string;
  reviewNotes?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

/** Alias for AppealStatusItem to maintain consistency across components */
export type Appeal = AppealStatusItem;

// ---- API Functions ----

/**
 * Submits a new user report.
 */
export async function submitReport(payload: ReportPayload): Promise<ApiResponse> {
  return await apiFetch<ApiResponse>("/report", "POST", payload);
}

/**
 * Submits a new appeal for a moderation action or status.
 */
export async function submitAppeal(payload: AppealPayload): Promise<ApiResponse> {
  return await apiFetch<ApiResponse>("/appeals", "POST", payload);
}

/**
 * Fetches appeals created by the currently authenticated user.
 */
export async function getMyAppeals(status?: string): Promise<AppealStatusItem[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const response = await apiFetch<ApiResponse<AppealStatusItem[]> | AppealStatusItem[]>(
    `/appeals/me${qs}`,
    "GET"
  );

  // Unwrap response if returned inside a standard API envelope
  const appeals = (response as ApiResponse<AppealStatusItem[]>)?.data || response;

  return Array.isArray(appeals) ? appeals : [];
}

/**
 * Fetches reports for moderation.
 */
export async function getModeratorReports(status = "pending"):
  Promise<ReportItem[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}&limit=200` : "?limit=200";
  const response = await apiFetch<ReportItem[] | null>(`/moderator/reports${qs}`, "GET");
  return Array.isArray(response) ? response : [];
}

/**
 * Updates the status of a moderator report.
 */
export async function updateModeratorReport(
  reportId: string,
  payload: { status: string; reviewNotes?: string }
): Promise<{ message: string }> {
  return await apiFetch<{ message: string }>(
    `/report/${encodeURIComponent(reportId)}`,
    "PUT",
    payload
  );
}

/**
 * Soft deletes a reported entity (e.g., user, post) by targetType and targetId.
 */
export async function softDeleteReportedEntity(
  targetType: string,
  targetId: string
): Promise<{ message: string }> {
  return await apiFetch<{ message: string }>(
    `/moderator/delete/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`,
    "PUT"
  );
}

/**
 * Fetches appeals for moderation.
 */
export async function getModeratorAppeals(status = "pending"):
  Promise<AppealStatusItem[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}&limit=200` : "?limit=200";
  const response = await apiFetch<AppealStatusItem[] | null>(`/moderator/appeals${qs}`, "GET");
  return Array.isArray(response) ? response : [];
}

/**
 * Updates the status of a moderator appeal.
 */
export async function updateModeratorAppeal(
  appealId: string,
  payload: { status: "approved" | "denied"; reviewNotes?: string }
): Promise<{ message: string }> {
  return await apiFetch<{ message: string }>(
    `/moderator/appeals/${encodeURIComponent(appealId)}`,
    "PUT",
    payload
  );
}

export default {
  submitReport,
  submitAppeal,
  getMyAppeals,
  getModeratorReports,
  updateModeratorReport,
  softDeleteReportedEntity,
  getModeratorAppeals,
  updateModeratorAppeal,
};
