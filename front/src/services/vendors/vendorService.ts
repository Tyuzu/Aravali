import { apiFetch } from "../../api/api.js";

function requireId(value: unknown, label: string): void {
  if (value === null || value === undefined || value === "") {
    throw new Error(`${label} is required.`);
  }
}

export interface VendorRecord {
  vendorid?: string;
  vendorId?: string;
  id?: string;
  [key: string]: unknown;
}

export interface VendorPayload {
  [key: string]: unknown;
}

export async function fetchVendors(): Promise<VendorRecord[]> {
  return apiFetch<VendorRecord[]>("/vendors", "GET");
}

export async function fetchVendor(vendorId: string): Promise<VendorRecord> {
  requireId(vendorId, "Vendor ID");
  return apiFetch<VendorRecord>(`/vendors/${vendorId}`, "GET");
}

export async function fetchEventVendors<T = VendorRecord[]>(eventId: string): Promise<T> {
  requireId(eventId, "Event ID");
  return apiFetch<T>(`/vendors/events/${eventId}`, "GET");
}

export async function createVendor(payload: VendorPayload): Promise<VendorRecord> {
  return apiFetch<VendorRecord>("/vendors", "POST", payload);
}

export async function updateVendor(
  vendorId: string,
  payload: VendorPayload
): Promise<VendorRecord> {
  requireId(vendorId, "Vendor ID");
  return apiFetch<VendorRecord>(`/vendors/vendor/${vendorId}`, "PATCH", payload);
}

export async function deleteVendor<T = unknown>(vendorId: string): Promise<T> {
  requireId(vendorId, "Vendor ID");
  return apiFetch<T>(`/vendors/vendor/${vendorId}`, "DELETE");
}

export async function hireEventVendor(eventId: string, vendorId: string): Promise<unknown> {
  requireId(eventId, "Event ID");
  requireId(vendorId, "Vendor ID");
  return apiFetch(`/vendors/events/${eventId}/hire`, "POST", { vendorid: vendorId });
}

export async function removeEventVendor(eventId: string, vendorId: string): Promise<unknown> {
  requireId(eventId, "Event ID");
  requireId(vendorId, "Vendor ID");
  return apiFetch(`/vendors/events/${eventId}/vendor/${vendorId}`, "DELETE");
}

export async function fetchAvailability<T = unknown>(vendorId: string): Promise<T> {
  requireId(vendorId, "Vendor ID");
  return apiFetch<T>(`/vendors/vendor/${vendorId}/availability`, "GET");
}

export async function getMyVendorRequests<T = unknown>(): Promise<T> {
  return apiFetch<T>(`/vendors/me/requests`, "GET");
}

export async function updateVendorHiringStatus<T = unknown>(
  hiringId: string,
  status: string
): Promise<T> {
  requireId(hiringId, "Hiring ID");
  requireId(status, "Status");
  return apiFetch<T>(`/vendors/hiring/${hiringId}/status`, "PATCH", { status });
}

export async function createAvailability<T = unknown>(
  vendorId: string,
  slot: Record<string, unknown>
): Promise<T> {
  requireId(vendorId, "Vendor ID");
  return apiFetch<T>(`/vendors/vendor/${vendorId}/availability`, "POST", slot);
}

export async function deleteAvailability<T = unknown>(
  vendorId: string,
  slotId: string
): Promise<T> {
  requireId(vendorId, "Vendor ID");
  requireId(slotId, "Slot ID");
  return apiFetch<T>(`/vendors/vendor/${vendorId}/availability/${slotId}`, "DELETE");
}

export async function fetchMyVendor(): Promise<VendorRecord> {
  return apiFetch<VendorRecord>("/vendors/me", "GET");
}
