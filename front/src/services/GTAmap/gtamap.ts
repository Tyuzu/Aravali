// gtaMap.ts

import { createElement } from "../../components/createElement.js";
import { Imagex } from "../../components/base/Imagex.js";
import { SRC_URL } from "../../api/api.js";
import {
  smoothZoom,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
  updateTransform,
  resetTransformState,
} from "../../components/ui/zoomBox/zoomboxHelpers.js";
import { handlePointerDown, handlePointerMove, handlePointerUp } from "./pointerEvents.js";
import { fetchGtaMapData, fetchGtaMapDeliveries, fetchGtaMapDistance, fetchGtaPlaceDetails } from "./api.js";
import type { GtaMapState, GtaLocation, LiveEntity, Territory, CategoryItem } from "./gtamap.types";
import { createMapStructure } from "./gtamap.dom.js";

interface GtaMapResponse {
  locations?: GtaLocation[];
  territories?: Territory[];
  floors?: GtaMapState["floors"];
  map?: { image?: string };
  categories?: CategoryItem[];
  permalink?: { floorLevel?: number; focusPoint?: { x: number; y: number }; zoom?: number };
}

export async function displayGtaMap(
  container: HTMLElement,
  isLoggedIn: boolean,
  entity: string = "india"
): Promise<void> {
  const urlParams = new URLSearchParams(window.location.search);
  const initialMarker = urlParams.get("marker");
  const initialX = urlParams.get("x") ? parseFloat(urlParams.get("x")!) : null;
  const initialY = urlParams.get("y") ? parseFloat(urlParams.get("y")!) : null;
  const initialZoom = urlParams.get("zoom") ? parseFloat(urlParams.get("zoom")!) : 1;
  const initialFloor = urlParams.get("floor") ? parseInt(urlParams.get("floor")!, 10) : null;
  const requestedEntity = urlParams.get("entity") || entity;
  const activeEntity = ["india", "ls", "cp"].includes(requestedEntity) ? requestedEntity : "india";
  if (activeEntity !== requestedEntity) {
    urlParams.set("entity", activeEntity);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("entity", activeEntity);
    window.history.replaceState(null, "", nextUrl);
  }

  const state: GtaMapState = {
    zoomLevel: initialZoom,
    panX: 0,
    panY: 0,
    angle: 0,
    flip: false,
    isDragging: false,
    startX: 0,
    startY: 0,
    velocityX: 0,
    velocityY: 0,
    currentIndex: 0,
    activeEntity,

    floors: [],
    currentFloor: initialFloor,

    locations: [],
    activeCategories: new Set(["all"]),
    liveEntities: new Map(),
    customWaypoint: null,
    activeMission: null,
    deliveryMissions: [],
    territories: [],
    liveEvents: [],
    searchQuery: "",

    isMeasuring: false,
    measurePoints: [],
    cursorCoords: { x: 0, y: 0 },
    timerIntervals: [],
    wsConnection: null,
    reconnectTimer: null,
  };
  const dom = createMapStructure(container, state, {
    onEntityChange: async (val: string) => {
      state.activeEntity = val;
      state.currentFloor = null;
      resetTransformState(state);
      applyTransform();
      await loadMapData();
    },
    toggleFullscreen: () => toggleFullscreen(),
    onSearch: (query: string) => {
      state.searchQuery = query.trim().toLowerCase();
      renderAllMarkers();
    },
  });

  const {
    mapWrapper,
    floorSelectorBar,
    zoomInBtn,
    zoomOutBtn,
    zoomResetBtn,
    categoryFilterBar,
    svgTerritoryLayer,
    svgRouteLayer,
    svgMeasureLayer,
    markersOverlay,
    lockedAreasOverlay,
    detailsPanel,
    coordsOverlay,
    radarCanvas,
    mapImage,
    transformLayer,
    mapViewport,
  } = dom;

  // Wire zoom controls now that DOM elements exist
  zoomInBtn.addEventListener("click", () => {
    mapImage.style.removeProperty("transform");
    mapImage.style.removeProperty("transform-origin");
    smoothZoom(
      {
        deltaY: -1,
        clientX: mapViewport.clientWidth / 2,
        clientY: mapViewport.clientHeight / 2,
      } as WheelEvent,
      mapImage,
      state,
      mapViewport
    );
    applyTransform();
  });
  zoomOutBtn.addEventListener("click", () => {
    mapImage.style.removeProperty("transform");
    mapImage.style.removeProperty("transform-origin");
    smoothZoom(
      {
        deltaY: 1,
        clientX: mapViewport.clientWidth / 2,
        clientY: mapViewport.clientHeight / 2,
      } as WheelEvent,
      mapImage,
      state,
      mapViewport
    );
    applyTransform();
  });
  zoomResetBtn.addEventListener("click", () => {
    resetTransformState(state);
    applyTransform();
  });

  /* =========================================================
        Transform & Render Loop
        ========================================================= */

  function applyTransform(): void {
    mapImage.style.removeProperty("transform");
    mapImage.style.removeProperty("transform-origin");
    updateTransform(transformLayer, state);
    const counterScale = Math.max(0.6, 1 / Math.sqrt(state.zoomLevel || 1));
    markersOverlay.style.setProperty("--gta-marker-scale", String(counterScale));
    updateRadarView();
  }

  function toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      mapWrapper.requestFullscreen().catch((err) => console.error(err));
    } else {
      document.exitFullscreen();
    }
  }

  /* =========================================================
        Multi-Floor & Interior Maps UI
        ========================================================= */

  function renderFloorSelector(): void {
    floorSelectorBar.innerHTML = "";
    if (!state.floors || state.floors.length === 0) {
      floorSelectorBar.classList.add("hidden");
      return;
    }

    floorSelectorBar.classList.remove("hidden");

    const mainBtn = createElement(
      "button",
      {
        class: `gta-floor-btn ${state.currentFloor === null ? "active" : ""}`,
        events: { click: () => switchFloor(null) },
      },
      ["Exterior"]
    );
    floorSelectorBar.appendChild(mainBtn);

    state.floors.forEach((f) => {
      const btn = createElement(
        "button",
        {
          class: `gta-floor-btn ${state.currentFloor === f.level ? "active" : ""}`,
          events: { click: () => switchFloor(f.level) },
        },
        [f.name || `Floor ${f.level}`]
      );
      floorSelectorBar.appendChild(btn);
    });
  }

  function switchFloor(floorLevel: number | null): void {
    state.currentFloor = floorLevel;
    renderFloorSelector();

    if (floorLevel === null) {
      mapImage.src = state.baseMapImageSrc || "";
    } else {
      const selectedFloor = state.floors.find((f) => f.level === floorLevel);
      if (selectedFloor && selectedFloor.image) {
        mapImage.src = selectedFloor.image;
      }
    }

    renderAllMarkers();
  }

  /* =========================================================
        Real-Time Tracking (WebSocket)
        ========================================================= */

  function initLiveTrackingWS(): void {
    if (state.wsConnection) {
      state.wsConnection.close();
    }
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/api/v1/gta/map/ws`;

    const ws = new WebSocket(wsUrl);

    ws.onmessage = (event: MessageEvent) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === "initial_state") {
          state.liveEntities.clear();
          (message.data || []).forEach((e: LiveEntity) => state.liveEntities.set(e.id, e));
        } else if (message.type === "entity_update" && message.data) {
          state.liveEntities.set(message.data.id, message.data);
        }
        renderAllMarkers();
        updateRadarView();
      } catch (err) {
        console.error("Error parsing WebSocket entity track packet:", err);
      }
    };

    ws.onclose = () => {
      state.reconnectTimer = window.setTimeout(() => {
        if (document.body.contains(mapWrapper)) {
          initLiveTrackingWS();
        }
      }, 5000);
    };

    state.wsConnection = ws;
  }

  /* =========================================================
        Category Filtering System
        ========================================================= */

  function renderCategoryFilters(serverCategories?: CategoryItem[]): void {
    categoryFilterBar.replaceChildren();
    const categories = serverCategories || [
      { id: "all", label: "All" },
      { id: "property", label: "🏢 Properties" },
      { id: "intel", label: "🔒 Intel" },
      { id: "live_event", label: "💀 Live Events" },
    ];

    categories
      .filter((cat) => cat.id === "all" || cat.count === undefined || cat.count > 0)
      .forEach((cat) => {
      const isActive = state.activeCategories.has(cat.id);
      const chip = createElement(
        "button",
        {
          class: `gta-filter-chip ${isActive ? "active" : ""}`,
          events: {
            click: () => {
              if (cat.id === "all") {
                state.activeCategories.clear();
                state.activeCategories.add("all");
              } else {
                state.activeCategories.delete("all");
                if (state.activeCategories.has(cat.id)) {
                  state.activeCategories.delete(cat.id);
                  if (state.activeCategories.size === 0) {
                    state.activeCategories.add("all");
                  }
                } else {
                  state.activeCategories.add(cat.id);
                }
              }
              renderCategoryFilters(serverCategories);
              renderAllMarkers();
            },
          },
        },
        [`${cat.icon || ""} ${cat.label} ${cat.count !== undefined ? `(${cat.count})` : ""}`]
      );

      categoryFilterBar.appendChild(chip);
      });
  }

  async function loadOwnDeliveryMarkers(): Promise<GtaLocation[]> {
    try {
      const response = await fetchGtaMapDeliveries();
      const responseRecord = response && typeof response === "object"
        ? response as Record<string, unknown>
        : {};
      const rawDeliveries = Array.isArray(response)
        ? response
        : Array.isArray(responseRecord.data)
          ? responseRecord.data
          : Array.isArray(responseRecord.deliveries)
            ? responseRecord.deliveries
            : [];
      const markers: GtaLocation[] = [];

      rawDeliveries.forEach((value, index) => {
        if (!value || typeof value !== "object") return;
        const delivery = value as Record<string, unknown>;
        const deliveryId = String(delivery.deliveryid ?? delivery.id ?? index);
        (["pickup_loc", "dropoff_loc"] as const).forEach((stopKey) => {
          const stop = delivery[stopKey];
          if (!stop || typeof stop !== "object") return;
          const location = stop as Record<string, unknown>;
          const lat = Number(location.lat ?? location.latitude);
          const lng = Number(location.lng ?? location.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 38 || lng < 68 || lng > 98) return;

          const stopLabel = stopKey === "pickup_loc" ? "Pickup" : "Drop-off";
          const address = typeof location.address === "string" ? location.address : "";
          markers.push({
            id: `delivery_${deliveryId}_${stopKey}`,
            name: address || `${stopLabel} location`,
            category: "delivery",
            x: ((lng - 68) / 30) * 100,
            y: ((38 - lat) / 32) * 100,
            icon: "📦",
            description: `${stopLabel} for your delivery (${String(delivery.status ?? "active")})`,
            details: { address, source: "Your deliveries", sourceId: deliveryId, url: "/deliveries" },
          });
        });
      });
      return markers;
    } catch (error) {
      console.warn("Could not load your delivery map markers", error);
      return [];
    }
  }

  /* =========================================================
        Minimap / Radar View
        ========================================================= */

  function updateRadarView(): void {
    const ctx = radarCanvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const w = radarCanvas.width;
    const h = radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);

    const primaryPlayer = Array.from(state.liveEntities.values())[0] || {
      position: { x: 50, y: 50 },
      heading: 0,
    };

    const px = primaryPlayer.position ? primaryPlayer.position.x : 50;
    const py = primaryPlayer.position ? primaryPlayer.position.y : 50;
    const heading = (primaryPlayer as LiveEntity).heading || 0;

    const mapScale = 3.5;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = "#0c1017";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-heading * Math.PI) / 180);

    if (mapImage && mapImage.complete && mapImage.naturalWidth !== 0) {
      const mapDrawWidth = w * mapScale;
      const mapDrawHeight = h * mapScale;

      const imgX = -(px / 100) * mapDrawWidth;
      const imgY = -(py / 100) * mapDrawHeight;

      ctx.drawImage(mapImage, imgX, imgY, mapDrawWidth, mapDrawHeight);
    }

    (state.locations || []).forEach((loc) => {
      if (state.currentFloor !== null && loc.floorLevel !== state.currentFloor) {
        return;
      }

      const mapDrawWidth = w * mapScale;
      const mapDrawHeight = h * mapScale;

      const relX = ((loc.x - px) / 100) * mapDrawWidth;
      const relY = ((loc.y - py) / 100) * mapDrawHeight;

      if (Math.hypot(relX, relY) < cx - 8) {
        ctx.fillStyle = "#3b82f6";
        ctx.beginPath();
        ctx.arc(relX, relY, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    state.liveEntities.forEach((entity) => {
      if (entity === primaryPlayer) {
        return;
      }

      const ex = entity.position ? entity.position.x : 50;
      const ey = entity.position ? entity.position.y : 50;

      const mapDrawWidth = w * mapScale;
      const mapDrawHeight = h * mapScale;

      const relX = ((ex - px) / 100) * mapDrawWidth;
      const relY = ((ey - py) / 100) * mapDrawHeight;

      if (Math.hypot(relX, relY) < cx - 8) {
        ctx.fillStyle = entity.type === "vehicle" ? "#eab308" : "#ef4444";
        ctx.beginPath();
        ctx.arc(relX, relY, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.restore();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 35, 0, Math.PI * 2);
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  /* =========================================================
        Measurement Tool Logic
        ========================================================= */

  async function renderMeasurementLayer(): Promise<void> {
    svgMeasureLayer.replaceChildren();
    if (!state.isMeasuring || state.measurePoints.length === 0) {
      return;
    }

    const p1 = state.measurePoints[0];
    const p2 = state.measurePoints[1];

    if (!p1) {
      return;
    }

    const circle1 = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle1.setAttribute("cx", String(p1.x));
    circle1.setAttribute("cy", String(p1.y));
    circle1.setAttribute("r", "1.5");
    circle1.setAttribute("class", "gta-measure-node");
    svgMeasureLayer.appendChild(circle1);

    if (p2) {
      const circle2 = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle2.setAttribute("cx", String(p2.x));
      circle2.setAttribute("cy", String(p2.y));
      circle2.setAttribute("r", "1.5");
      circle2.setAttribute("class", "gta-measure-node");
      svgMeasureLayer.appendChild(circle2);

      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", String(p1.x));
      line.setAttribute("y1", String(p1.y));
      line.setAttribute("x2", String(p2.x));
      line.setAttribute("y2", String(p2.y));
      line.setAttribute("class", "gta-measure-line");
      svgMeasureLayer.appendChild(line);

      try {
        const res: unknown = await fetchGtaMapDistance(p1.x, p1.y, p2.x, p2.y);
        const resRecord = res && typeof res === "object" ? (res as Record<string, unknown>) : {};
        const data = (resRecord.data ?? res) as Record<string, unknown>;
        const distanceMeters = Number(data.distanceMeters ?? 0);
        const estimatedTravel =
          typeof data.estimatedTravel === "string" ? data.estimatedTravel : "";

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String((p1.x + p2.x) / 2));
        text.setAttribute("y", String((p1.y + p2.y) / 2 - 2));
        text.setAttribute("class", "gta-measure-text");
        text.textContent = `${distanceMeters}m (${estimatedTravel} travel)`;
        svgMeasureLayer.appendChild(text);
      } catch (err) {
        const fallbackDist = Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y) * 50);
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String((p1.x + p2.x) / 2));
        text.setAttribute("y", String((p1.y + p2.y) / 2 - 2));
        text.setAttribute("class", "gta-measure-text");
        text.textContent = `~${fallbackDist}m`;
        svgMeasureLayer.appendChild(text);
      }
    }
  }

  /* =========================================================
        Territory Heatmaps & Interactions
        ========================================================= */

  function renderTerritoryHeatmaps(territories: Territory[]): void {
    svgTerritoryLayer.innerHTML = "";
    (territories || []).forEach((t) => {
      const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      const pointsString = (t.polygonPoints || t.points || [])
        .map((p) => `${p.x},${p.y}`)
        .join(" ");
      polygon.setAttribute("points", pointsString);
      polygon.setAttribute("fill", t.color || "rgba(239, 68, 68, 0.35)");
      polygon.setAttribute("stroke", "rgba(255, 255, 255, 0.6)");
      polygon.setAttribute("stroke-width", "0.5");
      polygon.setAttribute("class", "gta-territory-polygon");
      polygon.addEventListener("click", (e: MouseEvent) => {
        e.stopPropagation();
        showTerritoryDetails(t);
      });
      svgTerritoryLayer.appendChild(polygon);
    });
  }

  function showTerritoryDetails(territory: Territory): void {
    detailsPanel.innerHTML = "";
    const closeBtn = createElement(
      "button",
      {
        class: "gta-details-close",
        events: { click: () => detailsPanel.classList.add("hidden") },
      },
      ["✕"]
    );
    const title = createElement("h4", { class: "gta-details-title" }, [
      `Turf: ${territory.gangName || territory.name}`,
    ]);
    const owner = createElement("p", { class: "gta-details-desc" }, [
      `Controlled by: ${territory.gangName || territory.owner}`,
    ]);
    const control = createElement("p", { class: "gta-details-desc" }, [
      `Control Level: ${territory.controlPct}%`,
    ]);
    detailsPanel.appendChild(closeBtn);
    detailsPanel.appendChild(title);
    detailsPanel.appendChild(owner);
    detailsPanel.appendChild(control);
    detailsPanel.classList.remove("hidden");
  }

  /* =========================================================
        Pointer & Touch Event Delegations
        ========================================================= */
  mapViewport.addEventListener("pointermove", (e: PointerEvent) => {
    const rect = transformLayer.getBoundingClientRect();
    const xPercent = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const yPercent = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    state.cursorCoords = { x: xPercent, y: yPercent };
    coordsOverlay.textContent = `X: ${xPercent.toFixed(2)} | Y: ${yPercent.toFixed(2)}`;

    if (state.isDragging) {
      handlePointerMove(e, state, transformLayer);
      applyTransform();
    }
  });

  mapViewport.addEventListener("pointerdown", (e: PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest(".gta-marker") || target.closest(".gta-locked-area")) {
      return;
    }

    if (state.isMeasuring) {
      if (state.measurePoints.length >= 2) {
        state.measurePoints = [];
      }
      state.measurePoints.push({ ...state.cursorCoords });
      renderMeasurementLayer();
      return;
    }

    handlePointerDown(e, state, transformLayer);
  });

  mapViewport.addEventListener("pointerup", (e: PointerEvent) => {
    if (state.isDragging) {
      handlePointerUp(e, state, transformLayer);
    }
  });

  mapViewport.addEventListener("pointercancel", (e: PointerEvent) => {
    if (state.isDragging) {
      handlePointerUp(e, state, transformLayer);
    }
  });

  mapViewport.addEventListener(
    "touchstart",
    (e: TouchEvent) => handleTouchStart(e, state, transformLayer),
    { passive: false }
  );
  mapViewport.addEventListener(
    "touchmove",
    (e: TouchEvent) => {
      handleTouchMove(e, state, transformLayer);
      applyTransform();
    },
    { passive: false }
  );
  mapViewport.addEventListener("touchend", (e: TouchEvent) => handleTouchEnd(e, state));

  mapViewport.addEventListener(
    "wheel",
    (e: WheelEvent) => {
      e.preventDefault();
      mapImage.style.removeProperty("transform");
      mapImage.style.removeProperty("transform-origin");
      smoothZoom(e, mapImage, state, mapViewport);
      applyTransform();
    },
    { passive: false }
  );

  mapViewport.addEventListener("dblclick", (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest(".gta-marker") || state.isMeasuring) {
      return;
    }
    state.customWaypoint = { x: state.cursorCoords.x, y: state.cursorCoords.y };
    renderAllMarkers();
    renderRoutePaths();
  });

  /* =========================================================
        Marker & Tracking Rendering
        ========================================================= */

  function renderAllMarkers(): void {
    markersOverlay.innerHTML = "";
    const filteredLocations = (state.locations || []).filter((loc) => {
      if (state.currentFloor !== null) {
        if (loc.floorLevel !== state.currentFloor) {
          return false;
        }
      } else {
        if (loc.floorLevel !== undefined && loc.floorLevel !== null) {
          return false;
        }
      }
      if (state.activeCategories.has("all")) {
        return true;
      }
      if (!state.activeCategories.has(loc.category)) {
        return false;
      }
      if (!state.searchQuery) {
        return true;
      }
      const haystack = [
        loc.name,
        loc.description,
        loc.category,
        loc.details?.address,
        loc.details?.source,
      ].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(state.searchQuery);
    });

    filteredLocations.forEach(renderSingleMarker);

    state.liveEntities.forEach((entity) => {
      if (state.currentFloor !== null && entity.floor !== state.currentFloor) {
        return;
      }
      if (state.currentFloor === null && entity.floor && entity.floor !== 0) {
        return;
      }
      const entityIcon = entity.type === "vehicle" ? "🚗" : "👤";
      const liveMarker = createElement(
        "div",
        {
          class: `gta-marker gta-marker-live gta-marker-${entity.type || "player"}`,
          style: {
            left: `${entity.position.x}%`,
            top: `${entity.position.y}%`,
            transform: `translate(-50%, -50%) rotate(${entity.heading || 0}deg)`,
          },
        },
        [
          createElement("span", { class: "gta-marker-icon" }, [entityIcon]),
          createElement("span", { class: "gta-marker-label" }, [
            `${entity.name} (${entity.speed} km/h)`,
          ]),
        ]
      );
      markersOverlay.appendChild(liveMarker);
    });

    if (state.customWaypoint) {
      const waypointEl = createElement(
        "div",
        {
          class: "gta-marker gta-marker-waypoint",
          style: { left: `${state.customWaypoint.x}%`, top: `${state.customWaypoint.y}%` },
          events: {
            click: (e: Event) => {
              e.stopPropagation();
              state.customWaypoint = null;
              renderAllMarkers();
              renderRoutePaths();
            },
          },
        },
        [
          createElement("span", { class: "gta-marker-icon" }, ["🈁"]),
          createElement("span", { class: "gta-marker-label" }, ["Waypoint"]),
        ]
      );
      markersOverlay.appendChild(waypointEl);
    }
  }

  function renderSingleMarker(loc: GtaLocation): void {
    const iconElement = loc.iconUrl
      ? Imagex({
          src: loc.iconUrl,
          fallback: "/assets/icon-192.png",
          class: "gta-marker-img-icon",
          alt: loc.name,
        })
      : createElement("span", { class: "gta-marker-icon" }, [loc.icon || "📍"]);
    const marker = createElement(
      "div",
      {
        class: `gta-marker gta-marker-${loc.category || "default"}`,
        style: { left: `${loc.x}%`, top: `${loc.y}%` },
        events: {
          click: (e: Event) => {
            e.stopPropagation();
            showLocationDetails(loc);
          },
        },
      },
      [iconElement, createElement("span", { class: "gta-marker-label" }, [loc.name])]
    );
    if (loc.liveEvent && loc.liveEvent.isLive) {
      const badge = createElement("span", { class: "gta-event-badge" }, [
        `${loc.liveEvent.remainingSecs}s`,
      ]);
      marker.appendChild(badge);
    }
    markersOverlay.appendChild(marker);
  }

  function renderRoutePaths(): void {
    svgRouteLayer.innerHTML = "";
    if (!state.activeMission) {
      return;
    }
    const { from, to } = state.activeMission;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const d = `M ${from.x} ${from.y} Q ${(from.x + to.x) / 2} ${(from.y + to.y) / 2 - 10}, ${to.x} ${to.y}`;
    path.setAttribute("d", d);
    path.setAttribute("class", "gta-route-line gta-route-animated");
    svgRouteLayer.appendChild(path);
  }

  let detailsRequestId = 0;

  function showLocationDetails(loc: GtaLocation): void {
    const requestId = ++detailsRequestId;
    detailsPanel.innerHTML = "";
    const closeBtn = createElement(
      "button",
      {
        class: "gta-details-close",
        type: "button",
        "aria-label": "Close place details",
        events: {
          click: () => {
            detailsRequestId++;
            detailsPanel.classList.add("hidden");
          },
        },
      },
      ["✕"]
    );
    const title = createElement("h4", { class: "gta-details-title" }, [loc.name]);
    const heading = createElement("div", { class: "gta-details-heading" }, [title]);
    const badges = createElement("div", { class: "gta-details-badges" }, [
      createElement("span", { class: "gta-details-badge" }, [formatMapCategory(loc.category)]),
    ]);
    const approximate = (loc.description || "").toLowerCase().includes("approximate map position");
    if (approximate) {
      badges.appendChild(createElement("span", { class: "gta-details-badge approximate" }, ["Approximate location"]));
    }
    const description = (loc.description || "No description available.")
      .replace(/\s*Approximate map position: this place has no saved coordinates\.?/i, "")
      .trim();
    const desc = createElement("p", { class: "gta-details-desc" }, [
      description || "No description available.",
    ]);
    const infoList = createElement("div", { class: "gta-details-info-list" });
    const addInfo = (label: string, value: string) => {
      if (!value.trim()) return;
      infoList.appendChild(createElement("div", { class: "gta-details-info-row" }, [
        createElement("span", { class: "gta-details-info-label" }, [label]),
        createElement("span", { class: "gta-details-info-value" }, [value]),
      ]));
    };

    detailsPanel.appendChild(closeBtn);
    detailsPanel.appendChild(heading);
    detailsPanel.appendChild(badges);
    detailsPanel.appendChild(desc);
    if (loc.details) {
      addInfo("Address", loc.details.address || "");
      if (loc.details.price) addInfo("Price", `$${loc.details.price.toLocaleString()}`);
      addInfo("Source", loc.details.source || "");
    }
    detailsPanel.appendChild(infoList);
    if (loc.details?.url) {
      const openLink = createElement("a", {
        class: "gta-details-link",
        href: loc.details.url,
      }, ["View full record", createElement("span", { "aria-hidden": "true" }, ["→"])]);
      detailsPanel.appendChild(openLink);
    }
    detailsPanel.classList.remove("hidden");

    if (loc.details?.source?.toLowerCase() === "places" && loc.details.sourceId) {
      void fetchGtaPlaceDetails(loc.details.sourceId).then((response) => {
        if (requestId !== detailsRequestId || detailsPanel.classList.contains("hidden")) return;
        const record = response && typeof response === "object"
          ? response as Record<string, unknown>
          : {};
        const place = record.data && typeof record.data === "object"
          ? record.data as Record<string, unknown>
          : record;
        const metadata = createElement("section", { class: "gta-details-extra" });
        const detailText = (key: string) => typeof place[key] === "string" ? place[key] as string : "";
        const locationContext = [detailText("city"), detailText("zipCode"), detailText("country")]
          .filter(Boolean)
          .join(", ");
        const status = detailText("status");
        if (status) {
          badges.appendChild(createElement("span", {
            class: `gta-details-badge status-${status.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`,
          }, [status.charAt(0).toUpperCase() + status.slice(1)]));
        }
        addInfo("Area", locationContext);
        addInfo("Contact", detailText("phone"));
        addInfo("Accessibility", detailText("accessibility_info"));
        const website = detailText("website") || detailText("website_url");
        if (website) {
          const websiteLink = createElement("a", {
            class: "gta-details-link secondary",
            href: website,
            target: "_blank",
            rel: "noopener noreferrer",
          }, ["Visit website", createElement("span", { "aria-hidden": "true" }, ["↗"])]);
          metadata.appendChild(websiteLink);
        }
        const tags = Array.isArray(place.tags)
          ? place.tags.filter((tag): tag is string => typeof tag === "string" && !!tag.trim())
          : [];
        if (tags.length) {
          metadata.appendChild(createElement("div", { class: "gta-details-tags" },
            tags.slice(0, 6).map((tag) => createElement("span", { class: "gta-details-tag" }, [tag]))));
        }
        if (metadata.childElementCount || infoList.childElementCount > (loc.details?.source ? 2 : 1)) {
          detailsPanel.insertBefore(metadata, detailsPanel.querySelector(".gta-details-link"));
        }
      }).catch(() => {
        // Keep the map-provided details visible when the record request fails.
      });
    }
  }

  function formatMapCategory(category: string): string {
    if (category === "petrol_pump") return "Petrol pump";
    return category.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  /* =========================================================
        API Data Fetching & Initialization
        ========================================================= */

  async function loadMapData(): Promise<void> {
    try {
      markersOverlay.innerHTML = "";
      lockedAreasOverlay.innerHTML = "";
      svgRouteLayer.innerHTML = "";
      detailsPanel.classList.add("hidden");

      const response: unknown = await fetchGtaMapData(
        state.activeEntity,
        isLoggedIn,
        initialMarker,
        initialX,
        initialY
      );
      const responseRecord =
        response && typeof response === "object" ? (response as Record<string, unknown>) : {};
      const mapData = (responseRecord.data ?? response) as GtaMapResponse;

      const deliveryMarkers = isLoggedIn && state.activeEntity === "india"
        ? await loadOwnDeliveryMarkers()
        : [];
      state.locations = [...(mapData.locations ?? []), ...deliveryMarkers];
      state.territories = mapData.territories ?? [];
      state.floors = mapData.floors ?? [];
      state.baseMapImageSrc =
        mapData.map?.image ?? `${SRC_URL || ""}/assets/maps/loc/fallback_map.svg`;

      mapImage.src = state.baseMapImageSrc || "";

      const categories = [...(mapData.categories ?? [])];
      const deliveryCategory = categories.find((category) => category.id === "delivery");
      if (deliveryCategory) deliveryCategory.count = deliveryMarkers.length;
      const allCategory = categories.find((category) => category.id === "all");
      if (allCategory) allCategory.count = state.locations.length;
      renderCategoryFilters(categories);
      renderFloorSelector();
      renderTerritoryHeatmaps(state.territories);
      renderAllMarkers();

      if (state.activeEntity) {
        initLiveTrackingWS();
      }
    } catch (err) {
      console.error("Error loading GTA map data:", err);
    }
  }

  /* =========================================================
        Initial Data Load
        ========================================================= */

  await loadMapData();
}
