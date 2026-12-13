import { createElement } from "../createElement.js";
import type { ChildInput, ElementAttributes } from "../createElement.js";

export interface ImagexAttributes extends Omit<
  Partial<HTMLImageElement>,
  "events" | "loading" | "decoding"
> {
  fallback?: string;
  decodeAsync?: boolean;
  classes?: string;
  class?: string;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
  decoding?: "async" | "sync" | "auto";
  events?: Record<string, (event: Event) => void> & {
    error?: (event: Event) => void;
  };
  [key: string]: unknown;
}

/**
 * Imagex component
 * - Async image decoding
 * - Single fallback attempt
 * - Prevents infinite error loops
 * - Leverages declarative events and attributes from createElement
 */
const Imagex = (
  attributes: ImagexAttributes = {},
  _children?: readonly ChildInput[]
): HTMLImageElement => {
  const {
    fallback = "/assets/fallbacks.png",
    decodeAsync = true,
    classes,
    class: className,
    loading = "lazy",
    fetchPriority,
    events = {},
    ...rest
  } = attributes;

  // 1. Normalize class strings using bracket notation for index signature safety
  const mergedClass = [className, classes].filter(Boolean).join(" ").trim();
  if (mergedClass) {
    rest["class"] = mergedClass;
  }

  // 2. Set loading, fetch priority, and decoding attributes using bracket notation
  rest["loading"] = loading;
  if (fetchPriority) {
    rest["fetchPriority"] = fetchPriority;
  }
  if (decodeAsync) {
    rest["decoding"] = "async";
  }

  let triedFallback = false;

  // 3. Inject error-handling lifecycle using bracket notation
  rest["events"] = {
    ...events,
    error: (event: Event) => {
      const img = event.currentTarget as HTMLImageElement | null;

      if (img) {
        if (triedFallback) {
          img.onerror = null;
          img.removeAttribute("src");
          img.alt = img.alt || "Image unavailable";
          img.classList.add("image-error");
        } else {
          triedFallback = true;
          if (typeof fallback === "string" && fallback.trim() !== "") {
            img.src = fallback;
          }
        }
      }

      // Execute the consumer's original error event handler if provided
      if (typeof events.error === "function") {
        events.error(event);
      }
    },
  };

  // Keep attribute handling type-safe through createElement's public interface.
  return createElement("img", rest as ElementAttributes) as HTMLImageElement;
};

export { Imagex };
export default Imagex;
export { Imagex as ImagexComponent };
