import { displayDynamicMap } from "../maps/genericMap.js";
import { fetchEventsPage } from "./api.js";

// --- Type Definitions / Interfaces ---

export interface MapBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface MapMarker {
  lat: number;
  lon: number;
  type: "event" | "shop" | string;
  name: string;
}

export interface LockedArea {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  dependsOn: string;
}

export interface MapOptions {
  mapImage: string;
  mapWidth: number;
  mapHeight: number;
  mapBounds: MapBounds;
  currentLocation: { lat: number; lon: number };
  markers: MapMarker[];
  showLegend: boolean;
  lockedAreas?: LockedArea[];
}

// --- Geolocation & Rendering Logic ---

export async function initializeNearbyEvents(container: HTMLElement): Promise<void> {
  if (!navigator.geolocation) {
    console.error("Geolocation is not supported by this browser.");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      await renderNearbyEvents(container, position.coords.latitude, position.coords.longitude);
    },
    async () => {
      await renderNearbyEvents(container, 37.7749, -122.4194);
    }
  );
}

async function renderNearbyEvents(container: HTMLElement, lat: number, lon: number): Promise<void> {
  type NearbyEvent = {
    title?: string;
    name?: string;
    eventid?: string | number;
    coords?: { latitude?: number; longitude?: number };
  };

  let events: NearbyEvent[] = [];
  try {
    const response = await fetchEventsPage<
      NearbyEvent[] | { data?: NearbyEvent[]; events?: NearbyEvent[] }
    >(1, 100);
    events = Array.isArray(response) ? response : (response.data ?? response.events ?? []);
  } catch (error) {
    console.error("Failed to load nearby events:", error);
  }

  const markers: MapMarker[] = events.flatMap((event) => {
    const latitude = event.coords?.latitude;
    const longitude = event.coords?.longitude;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return [];
    }
    return [
      {
        lat: latitude as number,
        lon: longitude as number,
        type: "event",
        name: event.title || event.name || "Event",
      },
    ];
  });

  const mapConfig: MapOptions = {
    mapImage: "/assets/city-map.jpg",
    mapWidth: 1200,
    mapHeight: 800,
    mapBounds: {
      minLat: lat - 0.1,
      maxLat: lat + 0.1,
      minLon: lon - 0.1,
      maxLon: lon + 0.1,
    },
    currentLocation: { lat, lon },
    markers,
    showLegend: true,
  };

  displayDynamicMap(container, mapConfig);
}

// This module only initializes when initializeNearbyEvents() is called.
