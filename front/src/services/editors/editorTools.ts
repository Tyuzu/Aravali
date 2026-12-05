import { createElement } from "../../components/createElement.js";
import { secnav, type NavItemConfig } from "../../components/layout/secNav.js";

interface ToolCardConfig {
  title: string;
  description: string;
  href: string;
  category: "Editors" | "Converters" | "Utilities";
  badge?: string;
  requiresAuth?: boolean;
}

const SUITE_TOOLS: ToolCardConfig[] = [
  // --- EDITORS ---
  {
    title: "Image Editor",
    description: "Crop, resize, apply filters, remove backgrounds, and retouch photos.",
    href: "/tools/online-image-editor",
    category: "Editors",
  },
  {
    title: "Video Editor",
    description: "Trim, merge, add subtitles, adjust speed, and export MP4/WebM.",
    href: "/tools/online-video-editor",
    category: "Editors",
  },
  {
    title: "Audio Editor",
    description: "Cut tracks, normalize volume, fade in/out, and reduce background noise.",
    href: "/tools/online-audio-editor",
    category: "Editors",
    badge: "New",
  },
  {
    title: "PDF Editor",
    description: "Annotate, sign, merge, split, and rearrange PDF pages effortlessly.",
    href: "/tools/online-pdf-editor",
    category: "Editors",
  },

  // --- CONVERTERS ---
  {
    title: "Image Converter",
    description: "Batch convert between PNG, JPG, WebP, AVIF, SVG, and ICO.",
    href: "/tools/online-image-converter",
    category: "Converters",
  },
  {
    title: "Video Converter",
    description: "Transcode MP4, MOV, MKV, AVI, and animated GIFs at high speed.",
    href: "/tools/online-video-converter",
    category: "Converters",
  },
  {
    title: "Audio Converter",
    description: "Convert MP3, WAV, FLAC, AAC, OGG, and extract audio from video.",
    href: "/tools/online-audio-converter",
    category: "Converters",
  },
  {
    title: "Document & eBook Converter",
    description: "Transform DOCX, PDF, Markdown, TXT, EPUB, and CSV files.",
    href: "/tools/online-document-converter",
    category: "Converters",
  },
  {
    title: "Archive & Unit Converter",
    description: "Extract or create ZIP/TAR archives and convert file sizes or aspect ratios.",
    href: "/tools/online-archive-converter",
    category: "Converters",
  },

  // --- UTILITIES & SCANNERS ---
  {
    title: "Document Scanner",
    description: "Auto-detect edges, deskew, and enhance receipts or notes via camera.",
    href: "/tools/online-document-scanner",
    category: "Utilities",
  },
  {
    title: "Image to Text (OCR)",
    description: "Extract editable text from scanned PDFs, screenshots, and photos.",
    href: "/tools/online-ocr-scanner",
    category: "Utilities",
    badge: "AI",
  },
  {
    title: "Media Compressor",
    description: "Shrink image, video, and PDF file sizes up to 80% without visible quality loss.",
    href: "/tools/online-media-compressor",
    category: "Utilities",
  },
  {
    title: "Screen & Webcam Recorder",
    description: "Capture your screen, window, or camera directly in the browser.",
    href: "/tools/online-screen-recorder",
    category: "Utilities",
  },
  {
    title: "QR & Barcode Studio",
    description: "Generate custom branded QR codes with logos or scan existing codes.",
    href: "/tools/online-qr-generator",
    category: "Utilities",
  },
  {
    title: "Cloud Media Vault",
    description: "Sync your converted files, templates, and editing history across devices.",
    href: "/tools/media-vault",
    category: "Utilities",
    requiresAuth: true,
  },
];

export function displayMediaEditor(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): void {
  const currentPath = window.location.pathname;

  // Main container
  const mediaEditorContainer = createElement(
    "div",
    { class: "media-editor-container" },
    []
  );

  // Header Section
  const headerWrapper = createElement(
    "div",
    { class: "media-editor-header-wrapper" },
    [
      createElement("h2", { class: "media-editor-header" }, [
        "Online Media & File Suite",
      ]),
      createElement("p", { class: "media-editor-description" }, [
        "Edit, convert, compress, and scan images, audio, video, and documents locally in your browser—fast, private, and zero downloads.",
      ]),
    ]
  );

  // Top-level Secondary Navigation (Grouped by primary workflows)
  const navItems: NavItemConfig[] = [
    {
      label: "All Tools",
      href: "/tools/media-suite",
      active: currentPath === "/tools/media-suite",
    },
    {
      label: "Image & Video",
      href: "/tools/online-image-editor",
      active:
        currentPath.includes("image") || currentPath.includes("video"),
    },
    {
      label: "Audio Studio",
      href: "/tools/online-audio-editor",
      active: currentPath.includes("audio"),
    },
    {
      label: "PDF & Docs",
      href: "/tools/online-pdf-editor",
      active:
        currentPath.includes("pdf") ||
        currentPath.includes("document") ||
        currentPath.includes("ocr"),
    },
    {
      label: "All Converters",
      href: "/tools/online-media-converter",
      active: currentPath.includes("converter"),
    },
  ];

  const secondaryNav = secnav(navItems);

  // Main content section
  const editorContent = createElement(
    "div",
    { class: "media-editor-content" },
    []
  );

  // Quick Privacy & Offline-Ready Banner
  const privacyBanner = createElement(
    "div",
    { class: "media-editor-privacy-bar" },
    [
      createElement("span", {}, [
        "🔒 Client-Side Processing: Files never leave your device unless saved to Cloud Vault.",
      ]),
    ]
  );
  editorContent.appendChild(privacyBanner);

  // Login notice card (conditionally rendered)
  if (!isLoggedIn) {
    const loginNotice = createElement(
      "div",
      { class: "media-editor-login-notice" },
      [
        createElement("div", { class: "notice-icon" }, ["ℹ️"]),
        createElement("div", { class: "notice-content" }, [
          createElement("strong", {}, ["Guest Mode Active"]),
          createElement("p", {}, [
            "All editors and converters work free in Guest Mode. Log in to unlock batch presets, larger file limits, and Cloud Media Vault history.",
          ]),
        ]),
      ]
    );
    editorContent.appendChild(loginNotice);
  }

  // Render Categorized Tool Grids
  const categories: Array<ToolCardConfig["category"]> = [
    "Converters",
    "Editors",
    "Utilities",
  ];

  categories.forEach((category) => {
    const categoryTools = SUITE_TOOLS.filter(
      (tool) => tool.category === category
    );

    const sectionHeader = createElement(
      "h3",
      { class: "media-category-title" },
      [category]
    );

    const grid = createElement(
      "div",
      { class: "media-tools-grid" },
      categoryTools.map((tool) => createToolCard(tool, isLoggedIn, currentPath))
    );

    const categorySection = createElement(
      "section",
      { class: "media-category-section" },
      [sectionHeader, grid]
    );

    editorContent.appendChild(categorySection);
  });

  // Assemble layout
  mediaEditorContainer.appendChild(headerWrapper);
  if (secondaryNav) {
    mediaEditorContainer.appendChild(secondaryNav);
  }
  mediaEditorContainer.appendChild(editorContent);

  contentContainer.replaceChildren(mediaEditorContainer);
}

/**
 * Helper to build individual tool cards with badges, active states, and lock indicators
 */
function createToolCard(
  tool: ToolCardConfig,
  isLoggedIn: boolean,
  currentPath: string
): HTMLElement {
  const isActive = currentPath === tool.href;
  const isLocked = Boolean(tool.requiresAuth && !isLoggedIn);

  const badgeElements: HTMLElement[] = [];
  if (tool.badge) {
    badgeElements.push(
      createElement("span", { class: "tool-badge" }, [tool.badge])
    );
  }
  if (isLocked) {
    badgeElements.push(
      createElement("span", { class: "tool-badge tool-badge-lock" }, ["Login"])
    );
  }

  const cardHeader = createElement("div", { class: "tool-card-header" }, [
    createElement("h4", { class: "tool-card-title" }, [tool.title]),
    ...badgeElements,
  ]);

  const cardBody = createElement("p", { class: "tool-card-description" }, [
    tool.description,
  ]);

  return createElement(
    "a",
    {
      href: tool.href,
      class: `media-tool-card ${isActive ? "active" : ""} ${
        isLocked ? "locked" : ""
      }`.trim(),
      "aria-label": `${tool.title} - ${tool.description}`,
    },
    [cardHeader, cardBody]
  );
}