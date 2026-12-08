import { createElement } from "../../components/createElement.js";

type RouteContainer = HTMLElement;

function section(title: string, text: string): HTMLElement {
  return createElement("section", {}, [
    createElement("h2", {}, title),
    createElement("p", {}, text),
  ]);
}

export async function AboutWebsite(concon: RouteContainer): Promise<void> {
  concon.append(
    createElement("div", {}, [
      createElement("h1", {}, "About Us"),
      section(
        "Who We Are",
        "We build reliable and scalable web solutions focused on performance, usability, and simplicity."
      ),
      section(
        "Our Mission",
        "To deliver efficient digital experiences without unnecessary complexity."
      ),
    ])
  );
}
