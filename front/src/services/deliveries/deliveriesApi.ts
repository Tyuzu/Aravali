import { apiFetch, type ApiFetchOptions } from "../../api/api.js";

const BASE_URL = "/deliveries";

// --- INTERFACES & TYPES ---
export interface DeliveryLocation {
  address?: string;
  lat?: number;
  lng?: number;
  [key: string]: unknown;
}

export interface DeliveryData {
  pickup_loc?: DeliveryLocation;
  dropoff_loc?: DeliveryLocation;
  pickup_contact?: string;
  dropoff_contact?: string;
  payout?: number | string;
  vehicle_type?: string;
  [key: string]: unknown;
}

export interface StatusData {
  status: string;
  otp?: string;
  [key: string]: unknown;
}

export interface ProofData {
  proofid?: string;
  type?: string;
  url: string;
  recipient_name?: string;
  notes?: string;
  timestamp?: string | number;
  [key: string]: unknown;
}

export interface DriverProfileData {
  name?: string;
  phone?: string;
  vehicle_type?: string;
  [key: string]: unknown;
}

export interface GPSLocationData {
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number;
  speed?: number;
}

export interface WebhookData {
  url: string;
  events: string[];
  [key: string]: unknown;
}

export interface DeliveryRecord {
  deliveryid?: string | number;
  id?: string | number;
  [key: string]: unknown;
}

export interface DriverMetrics {
  earnings?: number;
  completed?: number;
  rating?: number | null;
  [key: string]: unknown;
}

// --- DELIVERIES ---
export async function fetchAllDeliveries(
  params: Record<string, string | number | boolean> = {},
  options: ApiFetchOptions = {}
): Promise<DeliveryRecord[]> {
  const queryParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    queryParams.set(key, String(value));
  }
  const query = queryParams.toString();
  return await apiFetch<DeliveryRecord[]>(`${BASE_URL}${query ? `?${query}` : ""}`, "GET", null, options);
}

export async function fetchDeliveryById(deliveryId: string | number): Promise<DeliveryRecord> {
  return await apiFetch<DeliveryRecord>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}`, "GET");
}

export async function createDeliveryRequest(deliveryData: DeliveryData): Promise<DeliveryRecord> {
  return await apiFetch<DeliveryRecord>(BASE_URL, "POST", deliveryData);
}

export async function cancelDelivery(deliveryId: string | number): Promise<DeliveryRecord> {
  return await apiFetch<DeliveryRecord>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}`, "DELETE");
}

// --- LIFECYCLE & STATUS UPDATES ---
export async function updateDeliveryLifecycle(
  deliveryId: string | number,
  action: string,
  body: unknown = null
): Promise<DeliveryRecord> {
  if (action === "cancel") {
    return await cancelDelivery(deliveryId);
  }
  return await apiFetch<DeliveryRecord>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/${encodeURIComponent(action)}`, "POST", body);
}

export async function updateDeliveryStatus(
  deliveryId: string | number,
  statusData: StatusData
): Promise<StatusData> {
  return await apiFetch<StatusData>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/status`, "PATCH", statusData);
}

// --- TRACKING & PROOF ---
export async function fetchDeliveryTracking<T = unknown>(deliveryId: string | number): Promise<T> {
  return await apiFetch<T>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/tracking`, "GET");
}

export async function fetchDeliveryLocation(deliveryId: string | number): Promise<unknown> {
  return await apiFetch(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/location`, "GET");
}

export async function fetchDeliveryEvents<T = unknown>(deliveryId: string | number): Promise<T> {
  return await apiFetch<T>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/events`, "GET");
}

export async function fetchStatusHistory<T = unknown>(deliveryId: string | number): Promise<T> {
  return await apiFetch<T>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/status-history`, "GET");
}

export async function addProofOfDelivery(
  deliveryId: string | number,
  proofData: ProofData
): Promise<ProofData> {
  return await apiFetch<ProofData>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/proof`, "POST", proofData);
}

export async function getProofOfDelivery(deliveryId: string | number): Promise<ProofData[]> {
  return await apiFetch<ProofData[]>(`${BASE_URL}/${encodeURIComponent(String(deliveryId))}/proof`, "GET");
}

// --- PUBLIC TRACKING ---
export async function fetchPublicTracking(token: string): Promise<unknown> {
  return await apiFetch(`/tracking/${encodeURIComponent(token)}`, "GET", null, { auth: false });
}

export async function fetchPublicLocation(token: string): Promise<unknown> {
  return await apiFetch(`/tracking/${encodeURIComponent(token)}/location`, "GET", null, { auth: false });
}

// --- DRIVER ENDPOINTS ---
export async function fetchDriverProfile(): Promise<DriverProfileData> {
  return await apiFetch<DriverProfileData>("/drivers/me", "GET");
}

export async function updateDriverProfile(data: DriverProfileData): Promise<DriverProfileData> {
  return await apiFetch<DriverProfileData>("/drivers/me", "PATCH", data);
}

export async function setDriverOnline(): Promise<unknown> {
  return await apiFetch("/drivers/me/online", "POST");
}

export async function setDriverOffline(): Promise<unknown> {
  return await apiFetch("/drivers/me/offline", "POST");
}

export async function fetchDriverStatus<T = unknown>(): Promise<T> {
  return await apiFetch<T>("/drivers/me/status", "GET");
}

export async function fetchDriverMetrics(): Promise<DriverMetrics> {
  return await apiFetch<DriverMetrics>("/drivers/me/metrics", "GET");
}

export async function fetchAvailableJobs<T = unknown>(options: ApiFetchOptions = {}): Promise<T> {
  return await apiFetch<T>("/drivers/me/deliveries", "GET", null, options);
}

export async function fetchActiveDeliveries<T = unknown>(options: ApiFetchOptions = {}): Promise<T> {
  return await apiFetch<T>("/drivers/me/deliveries/active", "GET", null, options);
}

export async function claimDelivery(deliveryId: string | number): Promise<DeliveryRecord> {
  return await apiFetch<DeliveryRecord>(`/drivers/me/deliveries/${encodeURIComponent(String(deliveryId))}/claim`, "POST");
}

export async function acceptDriverJob(deliveryId: string | number): Promise<DeliveryRecord> {
  return await apiFetch<DeliveryRecord>(`/drivers/me/deliveries/${encodeURIComponent(String(deliveryId))}/accept`, "POST");
}

export async function rejectDriverJob(deliveryId: string | number): Promise<DeliveryRecord> {
  return await apiFetch<DeliveryRecord>(`/drivers/me/deliveries/${encodeURIComponent(String(deliveryId))}/reject`, "POST");
}

export async function sendGPSLocation(locationData: GPSLocationData): Promise<unknown> {
  return await apiFetch("/drivers/me/location", "POST", locationData);
}

export async function getCurrentGPS(): Promise<GPSLocationData | null> {
  return await apiFetch<GPSLocationData | null>("/drivers/me/location", "GET");
}

// --- WEBHOOKS ---
export async function createWebhook(data: WebhookData): Promise<WebhookData & DeliveryRecord> {
  return await apiFetch<WebhookData & DeliveryRecord>("/webhooks", "POST", data);
}

export async function listWebhooks(): Promise<WebhookData[]> {
  return await apiFetch<WebhookData[]>("/webhooks", "GET");
}

export async function getWebhook(webhookId: string | number): Promise<WebhookData & DeliveryRecord> {
  return await apiFetch<WebhookData & DeliveryRecord>(`/webhooks/${encodeURIComponent(String(webhookId))}`, "GET");
}

export async function updateWebhook(
  webhookId: string | number,
  data: Partial<WebhookData>
): Promise<WebhookData & DeliveryRecord> {
  return await apiFetch<WebhookData & DeliveryRecord>(`/webhooks/${encodeURIComponent(String(webhookId))}`, "PATCH", data);
}

export async function deleteWebhook(webhookId: string | number): Promise<unknown> {
  return await apiFetch(`/webhooks/${encodeURIComponent(String(webhookId))}`, "DELETE");
}

export async function testWebhook(webhookId: string | number): Promise<unknown> {
  return await apiFetch(`/webhooks/${encodeURIComponent(String(webhookId))}/test`, "POST");
}
