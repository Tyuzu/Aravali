import { createElement } from "../../createElement.js";

const hklegends = createElement("div", {
  id: "hotkey-help",
  style:
    "display:none; position:fixed; bottom:10px; right:10px; background:#111; color:#fff; padding:1rem; z-index:9999; font-size:0.9rem; max-width:300px; border-radius:6px;",
});
const heading = createElement("strong", {}, ["Hotkeys"]);
hklegends.append(heading, createElement("br"), createElement("br"));
const hotkeys = [
  "H — Flip Video",
  "+ — Zoom In",
  "- — Zoom Out",
  "Z/X/C — Speed ↓ / Reset / ↑",
  "B/N/M — Volume ↓ / ↑ / Mute",
  "V — Play / Pause",
  ", / . — Frame Back / Forward",
  "F — Fullscreen",
  "P — Picture-in-Picture",
  "0–9 — Seek %",
  "J/L — Seek ±10s",
  "S — Toggle Subtitles",
  "R — Rotate",
  "Alt+R — Reset Rotation",
  "? — Toggle this help",
];
for (const text of hotkeys) {
  hklegends.append(createElement("div", {}, [text]), createElement("br"));
}

export { hklegends };

/*
document.body.appendChild(hklegends);
window.addEventListener("keydown", async (e: KeyboardEvent): Promise<void> => {
  if (e.key === "?") {
    const help = document.getElementById("hotkey-help") as HTMLElement | null;
    if (help) {
      help.style.display = help.style.display === "none" ? "block" : "none";
    }
    e.preventDefault();
    return;
  }
});
*/
