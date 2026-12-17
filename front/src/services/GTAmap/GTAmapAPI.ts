import { apiFetch } from "../../api/api.js";

export async function fetchGtaMapData(
  entity: string,
  isLoggedIn: boolean,
  initialMarker?: string | null,
  initialX?: number | null,
  initialY?: number | null
): Promise<unknown> {
  let endpoint = `/gta/map?entity=${entity}&auth=${isLoggedIn}`;
  if (initialMarker) {
    endpoint += `&marker=${initialMarker}`;
  }
  if (initialX !== null && initialX !== undefined && initialY !== null && initialY !== undefined) {
    endpoint += `&x=${initialX}&y=${initialY}`;
  }

  return await apiFetch(endpoint);
}

export async function fetchGtaMapDeliveries(): Promise<unknown> {
  return await apiFetch("/deliveries");
}
export async function fetchGtaPlaceDetails(placeId: string): Promise<unknown> {
  return await apiFetch(`/places/place/${encodeURIComponent(placeId)}`);
}

export async function fetchGtaMapDistance(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): Promise<unknown> {
  return await apiFetch(`/gta/map/distance?x1=${x1}&y1=${y1}&x2=${x2}&y2=${y2}`);
}
