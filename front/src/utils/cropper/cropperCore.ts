import Cropper from "cropperjs";
import { CreateCropperOptions } from "./types.js";

type CropperCompatInstance = {
  destroy?: () => void;
  rotate?: (angle: number) => void;
  zoom?: (scale: number) => void;
  reset?: () => void;
  getCroppedCanvas?: (options?: Record<string, unknown>) => Promise<HTMLCanvasElement | null> | HTMLCanvasElement | null;
  getContainerData?: () => { width: number; height: number };
  setCropBoxData?: (data: { left: number; top: number; width: number; height: number }) => void;
};

export function createCropper({
  image,
  aspectRatio,
  cropTargetW,
  cropTargetH,
  onReady,
}: CreateCropperOptions): CropperCompatInstance {
  const cropper = new Cropper(image);

  const imageElement = cropper.getCropperImage() as unknown as {
    $ready?: (callback?: (image: HTMLImageElement) => unknown) => Promise<HTMLImageElement>;
    $rotate?: (angle: number | string, x?: number, y?: number) => unknown;
    $zoom?: (scale: number, x?: number, y?: number) => unknown;
  } | null;

  const selection = cropper.getCropperSelection() as unknown as {
    aspectRatio: number;
    x: number;
    y: number;
    width: number;
    height: number;
    $change?: (x: number, y: number, width?: number, height?: number, aspectRatio?: number) => unknown;
    $reset?: () => unknown;
    $center?: () => unknown;
    $toCanvas?: (options?: { width?: number; height?: number }) => Promise<HTMLCanvasElement>;
  } | null;

  if (selection) {
    selection.aspectRatio = aspectRatio;
  }

  const compat: CropperCompatInstance = {
    destroy: () => cropper.destroy(),
    rotate: (angle: number) => imageElement?.$rotate?.(`${angle}deg`),
    zoom: (scale: number) => imageElement?.$zoom?.(scale),
    reset: () => selection?.$reset?.(),
    getCroppedCanvas: async (options) => {
      if (!selection?.$toCanvas) {
        return null;
      }
      return selection.$toCanvas({
        width: typeof options?.width === "number" ? options.width : undefined,
        height: typeof options?.height === "number" ? options.height : undefined,
      });
    },
    getContainerData: () => {
      const rect = cropper.container.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    },
    setCropBoxData: (data) => {
      selection?.$change?.(data.left, data.top, data.width, data.height, aspectRatio);
    },
  };

  if (imageElement?.$ready) {
    void imageElement.$ready().then(() => {
      if (selection) {
        centerCropBox(compat, cropTargetW, cropTargetH);
        selection.$center?.();
      }
      onReady?.(cropper);
    });
  } else {
    onReady?.(cropper);
  }

  return compat;
}

export function destroyCropper(cropper: CropperCompatInstance | null): void {
  cropper?.destroy?.();
}

export function rotateLeft(cropper: CropperCompatInstance | null): void {
  cropper?.rotate?.(-90);
}

export function rotateRight(cropper: CropperCompatInstance | null): void {
  cropper?.rotate?.(90);
}

export function zoomIn(cropper: CropperCompatInstance | null, amount = 0.1): void {
  cropper?.zoom?.(amount);
}

export function zoomOut(cropper: CropperCompatInstance | null, amount = 0.1): void {
  cropper?.zoom?.(-amount);
}

export function resizeCropper(cropper: CropperCompatInstance | null): void {
  if (!cropper) {
    return;
  }

  try {
    cropper.reset?.();
  } catch {
    // noop
  }
}

export async function getCroppedCanvas(
  cropper: CropperCompatInstance | null,
  width: number,
  height: number
): Promise<HTMLCanvasElement | null> {
  if (!cropper) {
    return null;
  }

  return (
    (await cropper.getCroppedCanvas?.({
      width,
      height,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: "high",
    })) ?? null
  );
}

export function centerCropBox(
  cropper: CropperCompatInstance | null,
  cropTargetW: number,
  cropTargetH: number
): void {
  if (!cropper) {
    return;
  }

  const container = cropper.getContainerData?.();
  if (!container) {
    return;
  }

  const fitScale = Math.min(1, container.width / cropTargetW, container.height / cropTargetH);

  const cropWidth = cropTargetW * fitScale;
  const cropHeight = cropTargetH * fitScale;

  cropper.setCropBoxData?.({
    left: (container.width - cropWidth) / 2,
    top: (container.height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  });
}
