import { createControls } from "./controls.js";
import { QualityOption } from "../Vidpop.js";
import { setupSubtitles, SubtitleSource } from "./subtitles.js";

/**
 * Generates a video player with quality selection, subtitles, and advanced controls.
 */
async function generateVideoPlayer(
  mediaSrc: string,
  poster: string,
  qualities: QualityOption[],
  subtitles: SubtitleSource[],
  videoid: string | number
): Promise<HTMLDivElement> {
  const videoPlayer = document.createElement("div");
  videoPlayer.id = "video-player";
  videoPlayer.classList.add("flex");

  const video = document.createElement("video");
  video.id = "main-video";
  video.autoplay = true;
  video.loop = true;
  video.muted = true;
  video.poster = poster;
  video.preload = "metadata";
  video.crossOrigin = "anonymous";

  /** === HANDLE VIDEO QUALITY SELECTION === **/
  if (qualities.length !== 0) {
    const storedQuality = localStorage.getItem("videoQuality") || "144p";
    const defaultQuality =
      qualities.find((q) => q.label === storedQuality) || qualities[0];
    video.src = defaultQuality.src;
    video.setAttribute("data-quality", defaultQuality.label);

    // Append alternative quality sources
    qualities.forEach((quality) => {
      const source = document.createElement("source");
      source.src = quality.src;
      source.type = "video/mp4";
      source.setAttribute("data-quality", quality.label);
      video.appendChild(source);
    });
  } else {
    video.src = mediaSrc;
  }

  video.appendChild(
    document.createTextNode("Your browser does not support the video tag.")
  );

  /** === HANDLE SUBTITLES === **/
  if (subtitles.length !== 0) {
    const subtitleContainer = document.createElement("div");
    subtitleContainer.className = "subtitle-container";
    videoPlayer.appendChild(subtitleContainer);

    await setupSubtitles(video, subtitles, subtitleContainer);
  }

  /** === VIDEO CONTROLS === **/
  const controls = createControls(
    video,
    mediaSrc,
    qualities,
    videoid,
    videoPlayer
  );
  videoPlayer.appendChild(video);
  videoPlayer.appendChild(controls);

  /** === PROGRESS BAR LOGIC === **/
  const progressBar = controls.querySelector(".progress-bar") as HTMLElement | null;
  const progress = controls.querySelector(".progress") as HTMLElement | null;

  let isDragging = false;

  function updateProgressBar(): void {
    if (!isDragging && !isNaN(video.duration) && progress) {
      progress.style.width = `${(video.currentTime / video.duration) * 100}%`;
    }
  }

  video.addEventListener("timeupdate", updateProgressBar);

  function seekVideo(event: MouseEvent): void {
    if (!progressBar || !progress) {return;}
    const rect = progressBar.getBoundingClientRect();
    const fraction = Math.min(
      Math.max((event.clientX - rect.left) / rect.width, 0),
      1
    );
    video.currentTime = video.duration * fraction;
    progress.style.width = `${fraction * 100}%`;
  }

  progressBar?.addEventListener("mousedown", (event: MouseEvent) => {
    isDragging = true;
    seekVideo(event);
  });

  document.addEventListener("mousemove", (event: MouseEvent) => {
    if (isDragging) {
      seekVideo(event);
    }
  });

  document.addEventListener("mouseup", () => {
    if (isDragging) {
      isDragging = false;
    }
  });

  /** === TOGGLE PLAY/PAUSE ON CLICK === **/
  video.addEventListener("click", () =>
    video.paused ? video.play() : video.pause()
  );

  /** === HANDLE QUALITY SWITCHING WITHOUT RELOADING === **/
  if (qualities.length !== 0) {
    const qualitySelector = controls.querySelector(
      ".quality-selector"
    ) as HTMLSelectElement | null;

    qualitySelector?.addEventListener("change", (event: Event) => {
      const target = event.target as HTMLSelectElement;
      const selectedQualityLabel = target.value;
      const selectedQuality = qualities.find(
        (q) => q.label === selectedQualityLabel
      );

      if (!selectedQuality || selectedQuality.src === video.src) {
        return;
      }

      // Save preference
      localStorage.setItem("videoQuality", selectedQuality.label);

      // Preserve playback state
      const currentTime = video.currentTime;
      const isPaused = video.paused;

      // Switch source dynamically
      video.src = selectedQuality.src;
      video.setAttribute("data-quality", selectedQuality.label);

      video.addEventListener(
        "loadedmetadata",
        () => {
          video.currentTime = currentTime;
          if (!isPaused) {
            video.play();
          }
        },
        { once: true }
      );
    });
  }

  /** === HANDLE FULLSCREEN ROTATION ON MOBILE === **/
  videoPlayer.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement === videoPlayer) {
      if (isMobile() && video.videoWidth > video.videoHeight) {
        lockOrientation("landscape");
      }
    } else {
      if (isMobile()) {
        unlockOrientation();
      }
    }
  });

  return videoPlayer;
}

/** =================== ORIENTATION LOGIC =================== **/

/**
 * Detects if the user is on a mobile device.
 */
function isMobile(): boolean {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * Locks the screen orientation (only works inside fullscreen).
 */
function lockOrientation(orientation: string): void {
  try {
    (screen.orientation as any)?.lock?.(orientation).catch((err: unknown) => console.warn("Orientation lock failed:", err));
  } catch {
    // ignore
  }
}

/**
 * Unlocks screen orientation.
 */
function unlockOrientation(): void {
  try {
    (screen.orientation as any)?.unlock?.();
  } catch {
    // ignore
  }
}

export { generateVideoPlayer };