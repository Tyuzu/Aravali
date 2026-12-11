import { setupHotkeys } from "./hotkeys.js";
import { setupGestures } from "./gestureHandlers.js";
import { saveVideoProgress } from "./progressSaver.js";

export function setupVideoUtilityFunctions(
  video: HTMLVideoElement,
  videoid?: string | number
): () => void {
  const gestureCleanup = setupGestures(video);
  const hotkeyCleanup = setupHotkeys(video);
  const progressCleanup = videoid ? saveVideoProgress(video, videoid) : () => {};

  if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    (video.parentElement || document.body).classList.add("dark-mode");
  }

  return () => {
    hotkeyCleanup();
    progressCleanup();
    gestureCleanup();
  };
}
