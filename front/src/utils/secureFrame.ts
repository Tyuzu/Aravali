import { createElement } from "../components/createElement.js";

export function createSandboxedMapIframe(
  src: string,
  title: string,
  height: number
): HTMLIFrameElement {
  const iframe = createElement("iframe", {
    src,
    title,
    loading: "lazy",
    referrerPolicy: "strict-origin-when-cross-origin",
    style: {
      width: "100%",
      height: `${height}px`,
      border: "0",
    },
  });

  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("allow", "geolocation 'none'; camera 'none'; microphone 'none'");
  return iframe;
}
