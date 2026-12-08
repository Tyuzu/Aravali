import { createElement } from "../createElement.js";
import { sanitizeSvgMarkup } from "../../utils/domSafety.js";

export default function createIconButton(
  svg: string,
  href?: string | null,
  onClick?: (e: MouseEvent) => void
): HTMLDivElement {
  const icon = createElement("span", { class: "icon" }, []);
  const sanitizedSvg = sanitizeSvgMarkup(svg);
  if (sanitizedSvg) {
    icon.replaceChildren(sanitizedSvg);
  }

  const anchor = createElement("div", { class: "iconic-button" }, [icon]) as HTMLDivElement;
  if (href) {
    (anchor as unknown as Record<string, unknown>)["href"] = href;
  }
  if (onClick) {
    anchor.addEventListener("click", onClick as EventListener);
  }

  return anchor;
}
