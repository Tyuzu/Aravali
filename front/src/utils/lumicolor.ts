
export type RGBTuple = [r: number, g: number, b: number];
export type HexContrastColor = "#000000" | "#FFFFFF";

/**
 * Converts a valid HEX color into RGB.
 * Supports #RGB, #RGBA, #RRGGBB and #RRGGBBAA.
 */
function parseHexToRgb(hex: string): RGBTuple | null {
  if (typeof hex !== "string") return null;

  let value = hex.trim().replace(/^#/, "");

  if (/^[0-9a-fA-F]{3,4}$/.test(value)) {
    value = value
      .slice(0, 3)
      .split("")
      .map((char) => char + char)
      .join("");
  } else if (/^[0-9a-fA-F]{4}$/.test(value)) {
    value = value
      .slice(0, 3)
      .split("")
      .map((char) => char + char)
      .join("");
  } else if (/^[0-9a-fA-F]{8}$/.test(value)) {
    value = value.slice(0, 6);
  }

  if (!/^[0-9a-fA-F]{6}$/.test(value)) return null;

  const num = Number.parseInt(value, 16);

  return [
    (num >> 16) & 255,
    (num >> 8) & 255,
    num & 255,
  ];
}

/**
 * Calculates WCAG relative luminance.
 */
export function getRelativeLuminance(hexColor: string): number {
  const rgb = parseHexToRgb(hexColor);

  if (!rgb) return 0;

  const [r, g, b] = rgb.map((value) => {
    const channel = value / 255;

    return channel <= 0.04045
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Returns the most readable text color.
 */
export function getContrastColor(
  bgColor: string
): HexContrastColor {
  return getRelativeLuminance(bgColor) > 0.179
    ? "#000000"
    : "#FFFFFF";
}

/**
 * Calculates contrast ratio between two colors.
 */
export function getContrastRatio(
  color1: string,
  color2: string
): number {
  const l1 = getRelativeLuminance(color1);
  const l2 = getRelativeLuminance(color2);

  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);

  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Applies accessible colors to a button.
 */
export function applyButtonColors(
  element: HTMLElement | null,
  bgColor: string
): void {
  if (!element || !element.style) return;

  const contrastColor = getContrastColor(bgColor);

  element.style.backgroundColor = bgColor;
  element.style.color = contrastColor;
  element.style.borderColor = "transparent";
}
