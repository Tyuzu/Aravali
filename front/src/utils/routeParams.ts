export type RouteParamInput =
  | string
  | number
  | Record<string, string | number | undefined | null>
  | null
  | undefined;

export function resolveRouteParam(input: RouteParamInput, ...aliases: string[]): string {
  if (typeof input === "string") {
    return input;
  }
  if (typeof input === "number") {
    return String(input);
  }
  if (!input || typeof input !== "object") {
    return "";
  }

  const candidates = ["id", ...aliases];
  for (const key of candidates) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
    if (typeof value === "number") {
      return String(value);
    }
  }
  return "";
}

export function resolveRouteNumber(input: RouteParamInput, ...aliases: string[]): number | null {
  const value = resolveRouteParam(input, ...aliases);
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}
