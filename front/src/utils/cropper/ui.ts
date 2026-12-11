import { createElement } from "../../components/createElement.js";
import { CROP_SIZES } from "./constants.js";
import { CropPresetType } from "./types.js";

export type CropType = CropPresetType | (string & {});

export interface CropConfig {
  cropTargetW: number;
  cropTargetH: number;
  aspectRatio: number;
}

export interface StageSize {
  width: number;
  height: number;
}

export interface ImageCreationResult {
  image: HTMLImageElement;
  objectUrl: string;
}

export interface BuildUIOptions {
  file: File | Blob;
  type?: CropType;
  controlsPanel?: HTMLElement | null;
}

export interface BuildUIResult {
  overlay: HTMLElement;
  wrapper: HTMLElement;
  stage: HTMLElement;
  image: HTMLImageElement;
  objectUrl: string;
  cropTargetW: number;
  cropTargetH: number;
  aspectRatio: number;
}

export function getCropConfig(type: CropType = "avatar"): CropConfig {
  const config = CROP_SIZES[type as CropPresetType] || CROP_SIZES.avatar;
  return {
    cropTargetW: config.width,
    cropTargetH: config.height,
    aspectRatio: config.width / config.height,
  };
}

export function getStageSize(cropTargetW: number, cropTargetH: number): StageSize {
  const horizontalPadding = window.innerWidth <= 600 ? 12 : 32;
  const controlReserve = window.innerWidth <= 600 ? 390 : window.innerWidth <= 900 ? 330 : 285;
  const width = Math.max(280, Math.min(window.innerWidth - horizontalPadding, 1200));
  const height = Math.max(
    150,
    Math.min(window.innerHeight - controlReserve, window.innerWidth <= 600 ? 360 : 520)
  );

  // Keep the target aspect ratio in mind without allowing the crop UI to overflow.
  const targetWidth = Math.max(cropTargetW * 1.15, 280);
  const targetHeight = Math.max(cropTargetH * 1.15, 150);

  return {
    width: Math.min(width, Math.max(targetWidth, width)),
    height: Math.min(height, Math.max(targetHeight, height)),
  };
}

export function createOverlay(): HTMLElement {
  return createElement("div", {
    class: "crop-overlay",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Image cropper",
  });
}

export function createStage(cropTargetW: number, cropTargetH: number): HTMLElement {
  const size = getStageSize(cropTargetW, cropTargetH);
  return createElement("div", {
    class: "crop-stage",
    style: `width:${size.width}px;`,
  });
}

export function createWrapper(): HTMLElement {
  return createElement("div", {
    class: "crop-wrapper",
  });
}

export function createImage(file: File | Blob): ImageCreationResult {
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);

  image.src = objectUrl;
  image.alt = "Crop image";
  image.draggable = false;
  image.style.display = "block";
  image.style.maxWidth = "100%";
  image.style.maxHeight = "100%";
  image.style.userSelect = "none";
  image.style.willChange = "filter";

  return { image, objectUrl };
}

export function buildUI({ file, type = "avatar", controlsPanel }: BuildUIOptions): BuildUIResult {
  const { cropTargetW, cropTargetH, aspectRatio } = getCropConfig(type);

  const overlay = createOverlay();
  const wrapper = createWrapper();
  const stage = createStage(cropTargetW, cropTargetH);
  const { image, objectUrl } = createImage(file);

  stage.appendChild(image);
  wrapper.appendChild(stage);

  if (controlsPanel) {
    wrapper.appendChild(controlsPanel);
  }
  overlay.appendChild(wrapper);

  return {
    overlay,
    wrapper,
    stage,
    image,
    objectUrl,
    cropTargetW,
    cropTargetH,
    aspectRatio,
  };
}

export function mountOverlay(overlay: HTMLElement): void {
  document.body.appendChild(overlay);
}

export function unmountOverlay(overlay: HTMLElement | null | undefined): void {
  overlay?.parentNode?.removeChild(overlay);
}

export function lockBodyScroll(): string {
  const previous = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return previous;
}

export function unlockBodyScroll(previous: string): void {
  document.body.style.overflow = previous;
}

export function resizeStage(stage: HTMLElement, cropTargetW: number, cropTargetH: number): void {
  const size = getStageSize(cropTargetW, cropTargetH);
  stage.style.width = `${size.width}px`;
}
