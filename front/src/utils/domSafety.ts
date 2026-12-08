const SVG_ALLOWED_TAGS = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "title",
  "desc",
  "defs",
  "clipPath",
  "mask",
  "use",
  "symbol",
]);

const SAFE_URI_ATTRS = new Set(["href", "xlink:href"]);
const SAFE_SVG_ATTRS = new Set([
  "id",
  "class",
  "viewbox",
  "preserveaspectratio",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-opacity",
  "opacity",
  "transform",
  "clip-path",
  "mask",
  "aria-label",
  "role",
  "focusable",
]);

function sanitizeAttributes(element: Element, svg: boolean): void {
  for (const attr of [...element.attributes]) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on") || name === "style") {
      element.removeAttribute(attr.name);
      continue;
    }
    if (SAFE_URI_ATTRS.has(name)) {
      const value = attr.value.trim();
      if (!value.startsWith("#") && !/^https?:\/\//i.test(value) && !/^\/[^/]/.test(value)) {
        element.removeAttribute(attr.name);
      }
      continue;
    }
    if (svg && !SAFE_SVG_ATTRS.has(name) && name !== "xmlns") {
      element.removeAttribute(attr.name);
    }
  }
}

export function sanitizeSvgMarkup(markup: string): SVGElement | null {
  const template = document.createElement("template");
  template.innerHTML = markup;
  const svg = template.content.querySelector("svg");
  if (!svg) {
    return null;
  }

  for (const element of [svg, ...svg.querySelectorAll("*")]) {
    if (!SVG_ALLOWED_TAGS.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    sanitizeAttributes(element, true);
  }
  return svg as unknown as SVGElement;
}

const HTML_ALLOWED_TAGS = new Set([
  "a",
  "b",
  "br",
  "code",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "i",
  "li",
  "main",
  "ol",
  "p",
  "pre",
  "small",
  "span",
  "strong",
  "ul",
  "button",
]);

export function sanitizeHtmlMarkup(markup: string): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = markup;

  for (const element of [...template.content.querySelectorAll("*")]) {
    if (!HTML_ALLOWED_TAGS.has(element.tagName.toLowerCase())) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    sanitizeAttributes(element, false);
  }
  return template.content;
}

export function appendSanitizedHtml(container: Element, markup: string): void {
  container.appendChild(sanitizeHtmlMarkup(markup));
}
