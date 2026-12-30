// player.ts
import Button from "../../components/base/Button.js";
import { createElement } from "../../components/createElement.js";
import { playSVG, pauseSVG } from "../../components/svgs/featherSVGs";
import { sanitizeSvgMarkup } from "../../utils/domSafety.js";

// ------------------------ Interfaces & Types ------------------------

export interface Song {
  songid?: string | number;
  title?: string;
  audioUrl?: string;
  audioextn?: string;
  _playBtn?: HTMLElement | null;
  [key: string]: unknown;
}

interface PlayerState {
  container: HTMLElement | null;
  audio: HTMLAudioElement | null;
  currentPlayBtn: HTMLElement | null;
  currentIndex: number;
  songQueue: Song[];
  isShuffle: boolean;
  isAutoplay: boolean;
  objectUrl: string | null;
  sourceUrl: string;
}

export interface PlayerController {
  play: (song: Song, idx: number, btn?: HTMLElement) => void;
  playNext: () => void;
  setQueue: (songs: Song[]) => void;
  reset: () => void;
}

// ------------------------ Player State ------------------------
const state: PlayerState = {
  container: null,
  audio: null,
  currentPlayBtn: null,
  currentIndex: -1,
  songQueue: [],
  isShuffle: false,
  isAutoplay: true,
  objectUrl: null,
  sourceUrl: "",
};

// ------------------------ DOM Helpers ------------------------
function updatePlayButtonIcon(btn: HTMLElement | null, isPlaying: boolean): void {
  if (!btn) {
    return;
  }
  const svg = sanitizeSvgMarkup(isPlaying ? pauseSVG : playSVG);
  if (svg) {
    btn.replaceChildren(svg);
  } else {
    btn.replaceChildren();
  }
}

// ------------------------ Footer Creation ------------------------
export function createPlayerFooter(container: HTMLElement): void {
  if (state.audio && state.audio.isConnected) {
    return;
  }
  state.audio = null;

  const footer = createElement("footer", { class: "songs-footer" }) as HTMLElement;
  const audio = createElement("audio", { id: "songs-audio", controls: true }) as HTMLAudioElement;
  state.audio = audio;

  const shuffleBtn = Button(
    "Shuffle",
    "button",
    {
      click: () => {
        state.isShuffle = !state.isShuffle;
        shuffleBtn.classList.toggle("active", state.isShuffle);
      },
    },
    "shuffle-btn"
  ) as HTMLElement;

  const autoplayBtn = Button(
    "Autoplay",
    "button",
    {
      click: () => {
        state.isAutoplay = !state.isAutoplay;
        autoplayBtn.classList.toggle("active", state.isAutoplay);
      },
    },
    "autoplay-btn"
  ) as HTMLElement;

  footer.append(shuffleBtn, autoplayBtn, audio);
  container.append(footer);

  audio.addEventListener("ended", () => {
    updatePlayButtonIcon(state.currentPlayBtn, false);
    if (state.isAutoplay) {
      playNextSong();
    }
  });

  audio.addEventListener("pause", () => {
    updatePlayButtonIcon(state.currentPlayBtn, false);
  });

  audio.addEventListener("play", () => {
    updatePlayButtonIcon(state.currentPlayBtn, true);
  });

  audio.addEventListener("error", () => {
    updatePlayButtonIcon(state.currentPlayBtn, false);
  });
}

// ------------------------ Playback Logic ------------------------
function buildAudioUrl(song: Song): string {
  if (!song.audioUrl) {
    return "";
  }

  let url = song.audioUrl;
  const rawExtension = typeof song.audioextn === "string" ? song.audioextn.trim() : "";
  if (rawExtension) {
    const extension = rawExtension.startsWith(".") ? rawExtension : `.${rawExtension}`;
    if (!url.toLowerCase().endsWith(extension.toLowerCase())) {
      url += extension;
    }
  }

  return url;
}

function playSong(song: Song): void {
  if (!state.audio || !song.audioUrl) {
    return;
  }

  const audioUrl = buildAudioUrl(song);
  const absoluteAudioUrl = new URL(audioUrl, window.location.href).href;

  if (state.sourceUrl === absoluteAudioUrl) {
    if (!state.audio.paused) {
      state.audio.pause();
      updatePlayButtonIcon(state.currentPlayBtn, false);
    } else {
      void state.audio.play().then(() => {
        updatePlayButtonIcon(song._playBtn ?? state.currentPlayBtn, true);
      }).catch((err: unknown) => {
        console.error("Unable to resume song:", err);
        updatePlayButtonIcon(song._playBtn ?? null, false);
      });
      state.currentPlayBtn = song._playBtn ?? state.currentPlayBtn;
    }
    return;
  }

  updatePlayButtonIcon(state.currentPlayBtn, false);
  state.currentPlayBtn = song._playBtn ?? null;
  state.sourceUrl = absoluteAudioUrl;

  void (async () => {
    try {
      if (state.objectUrl) {
        URL.revokeObjectURL(state.objectUrl);
        state.objectUrl = null;
      }

      const response = await fetch(absoluteAudioUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      state.objectUrl = objectUrl;
      if (!state.audio) return;

      state.audio.src = objectUrl;
      await state.audio.play();
      updatePlayButtonIcon(state.currentPlayBtn, true);
    } catch (err: unknown) {
      console.error("Unable to play song:", err);
      updatePlayButtonIcon(state.currentPlayBtn, false);
    }
  })();
}

function playNextSong(): void {
  const { songQueue } = state;
  if (!songQueue.length) {
    return;
  }

  state.currentIndex = state.isShuffle
    ? Math.floor(Math.random() * songQueue.length)
    : (state.currentIndex + 1) % songQueue.length;

  const nextSong = songQueue[state.currentIndex];
  if (nextSong) {
    playSong(nextSong);
  }
}

// ------------------------ State Control ------------------------
function setSongQueue(songs: Song[]): void {
  state.songQueue = songs || [];
  state.currentIndex = -1;
}

function setCurrentIndex(idx: number): void {
  state.currentIndex = idx;
}

function resetPlayer(): void {
  if (state.audio) {
    state.audio.pause();
  }
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
  }
  state.container = null;
  state.audio = null;
  state.currentPlayBtn = null;
  state.currentIndex = -1;
  state.songQueue = [];
  state.isShuffle = false;
  state.isAutoplay = true;
  state.objectUrl = null;
  state.sourceUrl = "";
}

// ------------------------ Public Interface ------------------------
function initPlayer(container: HTMLElement): PlayerController {
  if (!container) {
    throw new Error("Container is required for player");
  }
  state.container = container;

  return {
    play: (song: Song, idx: number, btn?: HTMLElement) => {
      setCurrentIndex(idx);
      song._playBtn = btn ?? null;
      playSong(song);
    },
    playNext: playNextSong,
    setQueue: setSongQueue,
    reset: resetPlayer,
  };
}

export { initPlayer, playSong, playNextSong, setSongQueue, setCurrentIndex, resetPlayer };
