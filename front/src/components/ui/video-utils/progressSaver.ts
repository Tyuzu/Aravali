export function saveVideoProgress(video: HTMLVideoElement, postId: string | number): (() => void) {
  if (!postId) {
    return () => {};
  }

  let interval: number | null = null;

  const saveProgress = (): void => {
    if (!video.paused && video.currentTime > 0) {
      localStorage.setItem(`videoProgress-${postId}`, video.currentTime.toString());
    }
  };

  const startSaving = (): void => {
    if (interval !== null) {
      return;
    }
    interval = window.setInterval(saveProgress, 5000);
  };

  const stopSaving = (): void => {
    if (interval !== null) {
      window.clearInterval(interval);
      interval = null;
    }
  };

  const restoreProgress = (): void => {
    const saved = localStorage.getItem(`videoProgress-${postId}`);
    if (saved) {
      video.currentTime = parseFloat(saved);
    }
  };

  const clearProgress = (): void => {
    localStorage.removeItem(`videoProgress-${postId}`);
    stopSaving();
  };

  video.addEventListener("loadedmetadata", restoreProgress);
  video.addEventListener("play", startSaving);
  video.addEventListener("pause", stopSaving);
  video.addEventListener("ended", clearProgress);

  return () => {
    stopSaving();
    video.removeEventListener("loadedmetadata", restoreProgress);
    video.removeEventListener("play", startSaving);
    video.removeEventListener("pause", stopSaving);
    video.removeEventListener("ended", clearProgress);
  };
}
