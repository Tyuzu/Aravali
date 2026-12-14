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
import { fetchGtaMapEntities, fetchGtaMapData, fetchGtaMapDistance } from "./api.js";
import type { GtaMapEntityOption, GtaMapState, GtaLocation, LiveEntity, Territory, CategoryItem } from "./gtamap.types";
import { createMapStructure } from "./gtamap.dom.js";

interface DistrictBorderFeature {
  name: string;
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
}

interface GtaMapResponse {
  entity?: string;
  title?: string;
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
  entity: string = ""
): Promise<void> {
  const urlParams = new URLSearchParams(window.location.search);
  const initialMarker = urlParams.get("marker");
  const initialX = urlParams.get("x") ? parseFloat(urlParams.get("x")!) : null;
  const initialY = urlParams.get("y") ? parseFloat(urlParams.get("y")!) : null;
  const initialZoom = urlParams.get("zoom") ? parseFloat(urlParams.get("zoom")!) : 1;
  const initialFloor = urlParams.get("floor") ? parseInt(urlParams.get("floor")!, 10) : null;
  const initialDistrict = urlParams.get("district") || "";

  let entities: GtaMapEntityOption[] = [];
  try {
    const entityResponse: unknown = await fetchGtaMapEntities();
    const entityRecord = entityResponse && typeof entityResponse === "object"
      ? (entityResponse as Record<string, unknown>)
      : {};
    const entityData = entityRecord.data ?? entityResponse;
    if (Array.isArray(entityData)) {
      entities = entityData.filter((item): item is GtaMapEntityOption =>
        !!item && typeof item === "object" &&
        typeof (item as GtaMapEntityOption).entity === "string" &&
        typeof (item as GtaMapEntityOption).title === "string"
      );
    }
  } catch (err) {
    console.error("Error loading GTA map entities:", err);
  }

  const requestedEntity = urlParams.get("entity") || entity;
  const activeEntity = entities.find((item) => item.entity === requestedEntity)?.entity
    ?? entities[0]?.entity
    ?? requestedEntity
    ?? "";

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
    activeDistrict: initialDistrict,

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
  let districtBorderFeatures: DistrictBorderFeature[] = [];

  const dom = createMapStructure(container, state, entities, {
    onEntityChange: async (val: string) => {
      state.activeEntity = val;
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("entity", val);
      window.history.replaceState(null, "", nextUrl);
      state.currentFloor = null;
      state.activeDistrict = "";
      resetTransformState(state);
      applyTransform();
      await loadMapData();
    },
    toggleFullscreen: () => toggleFullscreen(),
    onSearch: (query: string) => {
      state.searchQuery = query.trim().toLowerCase();
      renderAllMarkers();
    },
    onDistrictChange: (district: string) => switchDistrict(district),
  });

  const {
    mapWrapper,
    districtSelector,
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

    categories.forEach((cat) => {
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
      if (state.activeDistrict) {
        const districtText = [loc.name, loc.description, loc.details?.address, loc.details?.source]
          .filter(Boolean).join(" ").toLowerCase();
        if (!districtText.includes(state.activeDistrict.toLowerCase())) return false;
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

  function showLocationDetails(loc: GtaLocation): void {
    detailsPanel.innerHTML = "";

    const closeBtn = createElement("button", {
      class: "gta-details-close",
      type: "button",
      "aria-label": "Close details",
      events: { click: () => detailsPanel.classList.add("hidden") },
    }, ["✕"]);

    const categoryLabel = loc.category
      ? loc.category.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase())
      : "Map Location";

    const header = createElement("div", { class: "gta-details-header" }, [
      createElement("span", { class: "gta-details-icon" }, [loc.icon || "📍"]),
      createElement("div", { class: "gta-details-heading" }, [
        createElement("span", { class: "gta-details-category" }, [categoryLabel]),
        createElement("h4", { class: "gta-details-title" }, [loc.name]),
      ]),
    ]);

    const desc = createElement("p", { class: "gta-details-desc" }, [
      loc.description || "No description available.",
    ]);

    detailsPanel.appendChild(closeBtn);
    detailsPanel.appendChild(header);
    detailsPanel.appendChild(desc);

    if (loc.details) {
      const metadata = createElement("div", { class: "gta-details-meta" });

      if (loc.details.address) {
        metadata.appendChild(createElement("div", { class: "gta-details-info" }, [
          createElement("span", { class: "gta-details-info-label" }, ["Address"]),
          createElement("span", { class: "gta-details-info-value" }, [loc.details.address]),
        ]));
      }
      if (loc.details.price) {
        metadata.appendChild(createElement("div", { class: "gta-details-info" }, [
          createElement("span", { class: "gta-details-info-label" }, ["Price"]),
          createElement("span", { class: "gta-details-info-value" }, [`$${loc.details.price.toLocaleString()}`]),
        ]));
      }
      if (loc.details.source) {
        metadata.appendChild(createElement("div", { class: "gta-details-info" }, [
          createElement("span", { class: "gta-details-info-label" }, ["Source"]),
          createElement("span", { class: "gta-details-info-value" }, [loc.details.source]),
        ]));
      }

      if (metadata.childElementCount) {
        detailsPanel.appendChild(metadata);
      }

      if (loc.details.url) {
        const openLink = createElement("a", {
          class: "gta-details-link",
          href: loc.details.url,
        }, ["Open record", createElement("span", { class: "gta-details-link-arrow" }, ["→"])]);
        detailsPanel.appendChild(openLink);
      }
    }

    detailsPanel.classList.remove("hidden");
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

      state.locations = mapData.locations ?? [];
      state.territories = mapData.territories ?? [];
      state.floors = mapData.floors ?? [];
      const configuredImage = mapData.map?.image;
      const isPlaceholder = !configuredImage || configuredImage.includes("fallback_map") || configuredImage.includes("fallbacks.png");
      const selectedEntity = entities.find((item) => item.entity === state.activeEntity);
      const friendlyTitle = mapData.title || selectedEntity?.title || state.activeEntity;
      state.baseMapImageSrc = isPlaceholder
        ? createStateMapPlaceholder(mapData.entity || state.activeEntity, friendlyTitle)
        : configuredImage;

      mapImage.src = state.baseMapImageSrc || "";
      mapImage.alt = friendlyTitle || "GTA Map";

      if (!isPlaceholder && configuredImage?.includes("/assets/maps/india/")) {
        try {
          state.baseMapImageSrc = await createStateOnlyMapSource(configuredImage);
          mapImage.src = state.baseMapImageSrc;
        } catch (err) {
          console.warn("Could not crop state SVG; using configured asset", err);
        }
      }

      renderCategoryFilters(mapData.categories ?? []);
      renderFloorSelector();
      renderDistrictSelector();
      renderTerritoryHeatmaps(state.territories);
      if (state.activeEntity === "haryana") await loadDistrictBorders();
      renderAllMarkers();

      if (state.activeEntity) {
        initLiveTrackingWS();
      }
    } catch (err) {
      console.error("Error loading GTA map data:", err);
    }
  }

  function renderDistrictSelector(): void {
    districtSelector.replaceChildren();
    districtSelector.appendChild(createElement("option", { value: "" }, ["All districts"]));
    if (state.activeEntity !== "haryana") {
      districtSelector.classList.add("hidden");
      return;
    }

    const districts = ["Ambala","Panchkula","Yamunanagar","Kurukshetra","Kaithal","Karnal","Panipat","Sonipat","Jind","Fatehabad","Sirsa","Hisar","Bhiwani","Charkhi Dadri","Rohtak","Jhajjar","Rewari","Mahendragarh","Gurugram","Faridabad","Palwal","Nuh"];
    districts.forEach((name) => districtSelector.appendChild(createElement("option", { value: name }, [name])));
    districtSelector.value = state.activeDistrict;
    districtSelector.classList.remove("hidden");
    if (state.activeDistrict) switchDistrict(state.activeDistrict);
  }

  function switchDistrict(district: string): void {
    state.activeDistrict = district;
    districtSelector.value = district;
    const nextUrl = new URL(window.location.href);
    if (district) nextUrl.searchParams.set("district", district);
    else nextUrl.searchParams.delete("district");
    window.history.replaceState(null, "", nextUrl);

    svgTerritoryLayer.querySelectorAll(".gta-district-polygon").forEach((polygon) => polygon.remove());
    renderDistrictBorders();

    if (!district) {
      resetTransformState(state);
      applyTransform();
      renderAllMarkers();
      return;
    }

    const districts: Record<string, [number, number]> = {
      Ambala:[48,18], Panchkula:[46,12], Yamunanagar:[55,22], Kurukshetra:[49,27], Kaithal:[43,32],
      Karnal:[52,38], Panipat:[58,48], Sonipat:[60,57], Jind:[39,50], Fatehabad:[29,45], Sirsa:[21,43],
      Hisar:[27,58], Bhiwani:[31,72], "Charkhi Dadri":[38,74], Rohtak:[46,65], Jhajjar:[51,75],
      Rewari:[61,82], Mahendragarh:[52,88], Gurugram:[68,76], Faridabad:[69,68], Palwal:[67,58], Nuh:[61,63],
    };
    const point = districts[district];
    if (point) {
      state.zoomLevel = 4.5;
      state.panX = -((point[0] - 50) / 100) * mapViewport.clientWidth * state.zoomLevel;
      state.panY = -((point[1] - 50) / 100) * mapViewport.clientHeight * state.zoomLevel;
      applyTransform();
    }
    renderAllMarkers();
  }

  /* =========================================================
        District Borders Loading & Rendering
        ========================================================= */

  async function loadDistrictBorders(): Promise<void> {
    if (districtBorderFeatures.length) {
      renderDistrictBorders();
      return;
    }

    try {
      const response = await fetch("/assets/maps/data/haryana-districts.json", { cache: "force-cache" });
      if (!response.ok) throw new Error(`District map returned ${response.status}`);
      const data = await response.json() as { features?: DistrictBorderFeature[] };
      districtBorderFeatures = data.features ?? [];
      renderDistrictBorders();
    } catch (err) {
      console.warn("Could not load Haryana district boundaries", err);
    }
  }

  function renderDistrictBorders(): void {
    if (state.activeEntity !== "haryana" || !districtBorderFeatures.length) return;

    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;

    const collectRings = (geometry: DistrictBorderFeature["geometry"]): number[][][] => {
      if (geometry.type === "Polygon") return geometry.coordinates as number[][][];
      return (geometry.coordinates as number[][][][]).flat();
    };

    districtBorderFeatures.forEach((feature) => {
      collectRings(feature.geometry).forEach((ring) => {
        ring.forEach((point) => {
          const lon = point[0];
          const lat = point[1];
          minLon = Math.min(minLon, lon);
          minLat = Math.min(minLat, lat);
          maxLon = Math.max(maxLon, lon);
          maxLat = Math.max(maxLat, lat);
        });
      });
    });

    const lonSpan = Math.max(maxLon - minLon, 0.0001);
    const latSpan = Math.max(maxLat - minLat, 0.0001);

    collectRings;
    districtBorderFeatures.forEach((feature) => {
      collectRings(feature.geometry).forEach((ring) => {
        const points = ring.map((point) => {
          const x = ((point[0] - minLon) / lonSpan) * 100;
          const y = (1 - (point[1] - minLat) / latSpan) * 100;
          return `${x.toFixed(3)},${y.toFixed(3)}`;
        }).join(" ");

        const active = feature.name.toLowerCase() === state.activeDistrict.toLowerCase();
        const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        polygon.setAttribute("points", points);
        polygon.setAttribute("fill", active ? "rgba(196, 167, 231, 0.42)" : "rgba(84, 164, 200, 0.08)");
        polygon.setAttribute("stroke", active ? "#c4a7e7" : "rgba(11, 110, 168, 0.78)");
        polygon.setAttribute("stroke-width", active ? "1.1" : "0.65");
        polygon.setAttribute("class", "gta-district-polygon");
        polygon.setAttribute("data-district", feature.name);
        svgTerritoryLayer.appendChild(polygon);
      });
    });
  }

  /* =========================================================
        Initial Data Load
        ========================================================= */

  await loadMapData();
  await loadDistrictBorders();
}

function createStateMapPlaceholder(entity: string, title: string): string {
  const safeTitle = title.replace(/[<>&"']/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4096 4096">
      <rect width="4096" height="4096" fill="#f7f1df"/>
      <g stroke="#b9ad91" stroke-width="8" opacity="0.28">
        ${Array.from({ length: 16 }, (_, i) => `<path d="M${i * 256} 0V4096M0 ${i * 256}H4096"/>`).join("")}
      </g>
      <path d="M2020 236L2330 430L2580 360L2820 620L2660 880L2880 1080L2750 1370L2910 1680L2700 1940L2840 2240L2640 2480L2480 2820L2170 3190L1840 3520L1660 3200L1390 2940L1260 2620L980 2380L760 2080L880 1760L710 1460L820 1180L1110 840L1360 620L1660 430L2020 236Z"
        fill="#eee8d5" stroke="#0b6ea8" stroke-width="32" stroke-linejoin="round"/>
      <text x="2048" y="1950" fill="#1f2d2d" font-family="Segoe UI, Arial, sans-serif" font-size="150" font-weight="700" text-anchor="middle">${safeTitle}</text>
      <text x="2048" y="2100" fill="#616161" font-family="Segoe UI, Arial, sans-serif" font-size="84" text-anchor="middle">${entity}</text>
      <text x="2048" y="2220" fill="#616161" font-family="Segoe UI, Arial, sans-serif" font-size="72" text-anchor="middle">Map image not configured</text>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

async function createStateOnlyMapSource(assetUrl: string): Promise<string> {
  const response = await fetch(assetUrl, { cache: "force-cache" });
  if (!response.ok) return assetUrl;
  const text = await response.text();
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const selected = doc.querySelector("#selected-state") as SVGGElement | null;
  if (!selected) return assetUrl;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  selected.querySelectorAll("polygon,polyline").forEach((shape) => {
    (shape.getAttribute("points") || "").trim().split(/\s+/).forEach((pair) => {
      const [x, y] = pair.split(",").map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    });
  });
  if (!Number.isFinite(minX)) return assetUrl;

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const padding = Math.max(width, height) * 0.06;
  const viewBox = `${minX - padding} ${minY - padding} ${width + padding * 2} ${height + padding * 2}`;
  selected.removeAttribute("filter");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img"><rect x="${minX - padding}" y="${minY - padding}" width="${width + padding * 2}" height="${height + padding * 2}" fill="#f7f1df"/><g>${selected.innerHTML}</g></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
