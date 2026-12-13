import { apiFetch, type ApiFetchOptions } from "../../api/api.js";

export async function createCropForFarm(
  farmId: string,
  formData: FormData | Record<string, unknown>
): Promise<unknown> {
  return await apiFetch(`/farms/farm/${farmId}/crops`, "POST", formData);
}

export async function updateFarm<T = unknown>(
  farmId: string | number,
  formData: Record<string, unknown> | FormData
): Promise<T> {
  return await apiFetch<T>(`/farms/farm/${farmId}`, "PUT", formData, {});
}

export async function fetchFarmDetails<T = unknown>(farmId: string | number): Promise<T> {
  return await apiFetch<T>(`/farms/farm/${farmId}`);
}

export async function fetchFarms(
  page: number,
  limit: number,
  options: ApiFetchOptions = {}
): Promise<unknown> {
  return await apiFetch(`/farms?page=${page}&limit=${limit}`, "GET", null, options);
}

export async function fetchMyFarms(): Promise<unknown> {
  return await apiFetch("/dash/farms");
}

export async function fetchCategoryItems<T = unknown>(queryString: string = ""): Promise<T> {
  const endpoint = `/crops${queryString ? `?${queryString}` : ""}`;
  return await apiFetch<T>(endpoint);
}

export async function acceptFarmOrder<T = unknown>(orderId: string | number): Promise<T> {
  return await apiFetch<T>(`/farmorders/order/${orderId}/accept`, "POST");
}

export async function rejectFarmOrder<T = unknown>(orderId: string | number): Promise<T> {
  return await apiFetch<T>(`/farmorders/order/${orderId}/reject`, "POST");
}

export async function deliverFarmOrder<T = unknown>(orderId: string | number): Promise<T> {
  return await apiFetch<T>(`/farmorders/order/${orderId}/deliver`, "POST");
}

export async function markFarmOrderPaid<T = unknown>(orderId: string | number): Promise<T> {
  return await apiFetch<T>(`/farmorders/order/${orderId}/markpaid`, "POST");
}

export async function bulkAcceptFarmOrders<T = unknown>(orderIds: (string | number)[]): Promise<T> {
  return await apiFetch<T>("/farmorders/bulk/accept", "POST", { orderIds });
}

export async function bulkRejectFarmOrders<T = unknown>(orderIds: (string | number)[]): Promise<T> {
  return await apiFetch<T>("/farmorders/bulk/reject", "POST", { orderIds });
}

export async function bulkDeliverFarmOrders<T = unknown>(
  orderIds: (string | number)[]
): Promise<T> {
  return await apiFetch<T>("/farmorders/bulk/deliver", "POST", { orderIds });
}

export async function fetchIncomingFarmOrders<T = unknown>(url: string): Promise<T> {
  return await apiFetch<T>(url);
}

export async function fetchWeather<T = unknown>(lat?: number, lng?: number): Promise<T> {
  let latitude = lat;
  let longitude = lng;

  if (typeof latitude !== "number" || typeof longitude !== "number") {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      throw new Error("Geolocation is unavailable");
    }

    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 15 * 60 * 1000,
      });
    });
    latitude = position.coords.latitude;
    longitude = position.coords.longitude;
  }

  const query = `?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`;
  return await apiFetch<T>(`/weather${query}`);
}

export default {
  createCropForFarm,
  updateFarm,
  fetchFarmDetails,
  fetchFarms,
  fetchMyFarms,
  fetchCategoryItems,
  acceptFarmOrder,
  rejectFarmOrder,
  deliverFarmOrder,
  markFarmOrderPaid,
  bulkAcceptFarmOrders,
  bulkRejectFarmOrders,
  bulkDeliverFarmOrders,
  fetchIncomingFarmOrders,
  fetchWeather,
};
