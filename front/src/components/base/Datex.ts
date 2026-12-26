import { createElement } from "../createElement.js";

export type DateInput = string | number | Date | null | undefined;

export interface DatexOptions {
  asString?: boolean;
  locale?: string;
  timeZone?: string;
  /** Treat timezone-less datetime strings as UTC (default: true for API compatibility) */
  assumeUtcForNaiveStrings?: boolean;
}

function parseDateInput(
  dateToPrint: DateInput,
  assumeUtcForNaiveStrings: boolean
): Date {
  if (dateToPrint instanceof Date) {
    return new Date(dateToPrint.getTime());
  }

  if (typeof dateToPrint === "number") {
    return new Date(dateToPrint);
  }

  if (typeof dateToPrint === "string") {
    const trimmed = dateToPrint.trim();
    if (!trimmed) return new Date(NaN);

    // Date-only (YYYY-MM-DD): keep as local calendar date to avoid UTC day-shift
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const [, y, m, d] = dateOnlyMatch.map(Number);
      return new Date(y, m - 1, d);
    }

    // Naive datetime (e.g. "2026-12-23 11:09:00" or "2026-12-23T11:09:00")
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
    if (!hasTimezone && assumeUtcForNaiveStrings) {
      const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
      return new Date(`${normalized}Z`);
    }

    return new Date(trimmed);
  }

  // null or undefined -> current local time per call
  return new Date();
}

// Overload signatures (preserving existing call sites)
function Datex(dateToPrint?: DateInput, asString?: true): string;
function Datex(dateToPrint: DateInput, asString: false): HTMLElement;
function Datex(dateToPrint: DateInput, options: DatexOptions & { asString?: true }): string;
function Datex(dateToPrint: DateInput, options: DatexOptions & { asString: false }): HTMLElement;
function Datex(
  dateToPrint: DateInput = undefined,
  asStringOrOptions: boolean | DatexOptions = true
): string | HTMLElement {
  const options: DatexOptions =
    typeof asStringOrOptions === "boolean"
      ? { asString: asStringOrOptions }
      : asStringOrOptions;

  const {
    asString = true,
    locale = "en-GB",
    timeZone, // undefined => system/user local timezone
    assumeUtcForNaiveStrings = true,
  } = options;

  const parsedDate = parseDateInput(dateToPrint, assumeUtcForNaiveStrings);

  if (Number.isNaN(parsedDate.getTime())) {
    const fallbackText = "Invalid Date";
    return asString
      ? fallbackText
      : (createElement("span", { class: "datex-invalid" }, [fallbackText]) as HTMLElement);
  }

  const formatted = parsedDate.toLocaleString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    ...(timeZone ? { timeZone } : {}),
  });

  if (asString) {
    return formatted;
  }

  return createElement(
    "time",
    { dateTime: parsedDate.toISOString() },
    [formatted]
  ) as HTMLElement;
}

export default Datex;
export { Datex as DatexComponent };