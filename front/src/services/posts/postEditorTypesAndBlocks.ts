import { createElement } from "../../components/createElement.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import Button from "../../components/base/Button.js";
import { resolveImagePath, PictureType, EntityType } from "../../utils/imagePaths.js";
import { uploadFile } from "../media/api/mediaApi.js";
import Notify from "../../components/ui/Notify.js";
import { getUploadKey } from "../newchat/fileUpload.js";

/* ---------------------- TYPES ---------------------- */
export type BlockType = "text" | "image" | "code" | "video";

export interface TextBlock {
  type: "text";
  content: string;
}

export interface ImageBlock {
  type: "image";
  url: string;
  alt?: string;
}

export interface CodeBlock {
  type: "code";
  language: string;
  content: string;
}

export interface VideoBlock {
  type: "video";
  url: string;
  caption: string;
}

export type Block = TextBlock | ImageBlock | CodeBlock | VideoBlock;

export interface UploadContext {
  entityType?: EntityType;
  entityId?: string | number;
}

interface UploadResult {
  savedname?: string;
  filename?: string;
  key?: string;
  name?: string;
  fileName?: string;
  url?: string;
  src?: string;
  path?: string;
}

export interface BlockPlugin<T extends Block = Block> {
  label: string;
  create: () => T;
  render: (
    block: T,
    update: (newBlock: T) => void,
    uploadCtx?: UploadContext
  ) => HTMLElement;
  sanitize: (block: T) => T | null;
}

export type PostTypeId = "standard" | "guide" | "tutorial" | "recipe";

export type PostField =
  | { id: string; label: string; type: "text"; placeholder?: string }
  | { id: string; label: string; type: "select"; options: string[]; placeholder?: string };

export interface PostTypeConfig {
  label: string;
  availableBlocks: BlockType[];
  fields: PostField[];
}

export interface RenderPostEditorOptions {
  isLoggedIn: boolean;
  postId?: string | number;
  contentContainer: HTMLElement;
  mode: "create" | "edit";
}

export interface Post {
  postid?: string | number;
  type?: PostTypeId | string;
  title?: string;
  hashtags?: string[];
  category?: string;
  subcategory?: string;
  blocks?: Block[] | unknown[];
  [key: string]: unknown;
}


/* ---------------------- MEDIA HELPERS ---------------------- */
const EXTERNAL_URL_RE = /^https?:\/\//i;

function isSafeMediaUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function resolveImagePreviewUrl(urlOrKey: string): string {
  const trimmed = urlOrKey.trim();
  if (!trimmed) return "";
  if (EXTERNAL_URL_RE.test(trimmed)) return trimmed;

  const dotIdx = trimmed.lastIndexOf(".");
  const baseName = dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed;
  return resolveImagePath(EntityType.BLOGPOST, PictureType.THUMB, `${baseName}.jpg`);
}

function extractUploadedLocation(result: UploadResult | null | undefined): string {
  if (!result) return "";
  return (
    result.url ||
    result.src ||
    result.path ||
    result.savedname ||
    result.filename ||
    result.key ||
    result.name ||
    result.fileName ||
    ""
  ).trim();
}

function createLabeledBlock(type: BlockType, label: string, children: HTMLElement[]): HTMLElement {
  return createElement("div", { class: `block block-${type}` }, [
    createElement("span", { class: "block-label" }, [label]),
    ...children,
  ]);
}

/* ---------------------- BLOCK PLUGINS ---------------------- */
export const BlockPlugins: { [K in BlockType]: BlockPlugin<Extract<Block, { type: K }>> } = {
  text: {
    label: "Text Block",
    create: () => ({ type: "text", content: "" }),
    render: (block, update) => {
      const input = createElement("textarea", { rows: "3", name: "textin" }) as HTMLTextAreaElement;
      input.value = block.content ?? "";
      input.addEventListener("input", () => update({ ...block, content: input.value }));

      return createLabeledBlock("text", BlockPlugins.text.label, [input]);
    },
    sanitize: (block) => (block.content.trim() ? block : null),
  },

  image: {
    label: "Image Block",
    create: () => ({ type: "image", url: "", alt: "" }),
    render: (block, update, uploadCtx) => {
      const fileInput = createElement("input", {
        type: "file",
        accept: "image/*",
      }) as HTMLInputElement;

      const altInput = createElement("input", {
        type: "text",
        placeholder: "Alt text (optional)",
      }) as HTMLInputElement;
      altInput.value = block.alt ?? "";

      const preview = createElement("img", {
        class: "image-preview",
        alt: block.alt || "Uploaded block image",
      }) as HTMLImageElement;

      const status = createElement("span", { class: "upload-status", "aria-live": "polite" }, []);

      const initialUrl = resolveImagePreviewUrl(block.url);
      if (initialUrl) preview.src = initialUrl;

      altInput.addEventListener("input", () => {
        const nextAlt = altInput.value;
        preview.alt = nextAlt || "Uploaded block image";
        update({ ...block, alt: nextAlt });
      });

      fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
          Notify("Please upload a valid image file.", { type: "error" });
          fileInput.value = "";
          return;
        }

        fileInput.disabled = true;
        status.textContent = "Uploading...";
        Notify("Uploading image...", { type: "info", duration: 2000 });

        try {
          const uploaded = (await uploadFile({
            id: crypto.randomUUID(),
            file,
            key: getUploadKey(file),
            entityType: uploadCtx?.entityType ?? EntityType.BLOGPOST,
            entityId: String(uploadCtx?.entityId ?? EntityType.BLOGPOST),
          })) as UploadResult;

          const location = extractUploadedLocation(uploaded);
          if (!location) {
            throw new Error("Server did not return an image URL or key.");
          }

          const updated: ImageBlock = { ...block, url: location };
          block = updated;
          update(updated);

          const nextPreview = resolveImagePreviewUrl(location);
          if (nextPreview) preview.src = nextPreview;
          status.textContent = "Uploaded";
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Unknown error";
          status.textContent = "Upload failed";
          Notify(`Upload failed: ${message}`, { type: "error" });
        } finally {
          fileInput.disabled = false;
        }
      });

      return createLabeledBlock("image", BlockPlugins.image.label, [
        fileInput,
        altInput,
        status,
        preview,
      ]);
    },
    sanitize: (block) => (block.url.trim() ? block : null),
  },

  code: {
    label: "Code Block",
    create: () => ({ type: "code", language: "js", content: "" }),
    render: (block, update) => {
      const langInput = createElement("input", {
        type: "text",
        placeholder: "Language (e.g. ts, python)",
      }) as HTMLInputElement;
      langInput.value = block.language ?? "";

      const codeArea = createElement("textarea", { rows: "5" }) as HTMLTextAreaElement;
      codeArea.value = block.content ?? "";

      langInput.addEventListener("input", () => update({ ...block, language: langInput.value }));
      codeArea.addEventListener("input", () => update({ ...block, content: codeArea.value }));

      return createLabeledBlock("code", BlockPlugins.code.label, [langInput, codeArea]);
    },
    sanitize: (block) => (block.content.trim() ? block : null),
  },

  video: {
    label: "Video Block",
    create: () => ({ type: "video", url: "", caption: "" }),
    render: (block, update) => {
      const urlInput = createElement("input", {
        type: "url",
        placeholder: "Video URL (https://...)",
      }) as HTMLInputElement;
      urlInput.value = block.url ?? "";

      const captionInput = createElement("input", {
        type: "text",
        placeholder: "Caption",
      }) as HTMLInputElement;
      captionInput.value = block.caption ?? "";

      const preview = createElement("video", {
        controls: "true",
        class: "video-preview",
      }) as HTMLVideoElement;

      if (isSafeMediaUrl(block.url)) {
        preview.src = block.url.trim();
      }

      urlInput.addEventListener("input", () => {
        const nextUrl = urlInput.value.trim();
        update({ ...block, url: nextUrl });
        if (isSafeMediaUrl(nextUrl)) {
          preview.src = nextUrl;
        } else {
          preview.removeAttribute("src");
        }
      });

      captionInput.addEventListener("input", () =>
        update({ ...block, caption: captionInput.value })
      );

      return createLabeledBlock("video", BlockPlugins.video.label, [
        urlInput,
        captionInput,
        preview,
      ]);
    },
    sanitize: (block) => (isSafeMediaUrl(block.url) ? block : null),
  },
};

/* ---------------------- POST TYPE PLUGINS ---------------------- */
export const PostTypes: Record<PostTypeId, PostTypeConfig> = {
  standard: {
    label: "Standard",
    availableBlocks: ["text", "image"],
    fields: [],
  },
  guide: {
    label: "Guide",
    availableBlocks: ["text", "image", "code"],
    fields: [
      {
        id: "difficulty",
        label: "Difficulty",
        type: "select",
        options: ["Easy", "Medium", "Hard"],
      },
    ],
  },
  tutorial: {
    label: "Tutorial",
    availableBlocks: ["text", "image", "code", "video"],
    fields: [{ id: "duration", label: "Duration (mins)", type: "text", placeholder: "e.g. 20" }],
  },
  recipe: {
    label: "Recipe",
    availableBlocks: ["text", "image", "video"],
    fields: [
      { id: "servings", label: "Servings", type: "text", placeholder: "e.g. 4" },
      { id: "cookTime", label: "Cook Time", type: "text", placeholder: "e.g. 30 mins" },
    ],
  },
};

/* ---------------------- HELPERS ---------------------- */
export function createSelectGroup(opts: {
  id: string;
  label: string;
  value: string;
  options: string[];
  required?: boolean;
}): HTMLElement {
  return createFormGroup({ type: "select", name: opts.id, ...opts });
}

export function createTextGroup(opts: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  required?: boolean;
}): HTMLElement {
  return createFormGroup({ type: "text", name: opts.id, ...opts });
}

/* ---------------------- BLOCK MANAGER ---------------------- */
export function createBlockManager(
  blocksContainer: HTMLElement,
  blocksTextarea: HTMLElement | HTMLTextAreaElement,
  uploadCtx?: UploadContext
) {
  let blocks: Block[] = [];
  let draggedIndex: number | null = null;

  const targetTextarea: HTMLTextAreaElement | null =
    blocksTextarea instanceof HTMLTextAreaElement
      ? blocksTextarea
      : blocksTextarea.querySelector("textarea");

  function sync(): void {
    if (targetTextarea) {
      targetTextarea.value = JSON.stringify(blocks, null, 2);
    }
  }

  function clearDragHighlights(): void {
    blocksContainer
      .querySelectorAll(".drag-over")
      .forEach((el) => el.classList.remove("drag-over"));
  }

  function moveBlock(fromIndex: number, toIndex: number): void {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= blocks.length ||
      toIndex >= blocks.length
    ) {
      return;
    }
    const [moved] = blocks.splice(fromIndex, 1);
    blocks.splice(toIndex, 0, moved);
    render();
    sync();
  }

  function setupDrag(node: HTMLElement, index: number): void {
    node.setAttribute("draggable", "true");

    node.addEventListener("dragstart", (e: DragEvent) => {
      draggedIndex = index;
      e.dataTransfer?.setData("text/plain", String(index));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
    });

    node.addEventListener("dragover", (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      clearDragHighlights();
      node.classList.add("drag-over");
    });

    node.addEventListener("dragleave", (e: DragEvent) => {
      if (!node.contains(e.relatedTarget as Node | null)) {
        node.classList.remove("drag-over");
      }
    });

    node.addEventListener("drop", (e: DragEvent) => {
      e.preventDefault();
      clearDragHighlights();

      const fromRaw = e.dataTransfer?.getData("text/plain");
      const parsed = fromRaw ? Number.parseInt(fromRaw, 10) : NaN;
      const fromIndex = Number.isNaN(parsed) ? draggedIndex : parsed;
      draggedIndex = null;

      if (fromIndex !== null) {
        moveBlock(fromIndex, index);
      }
    });

    node.addEventListener("dragend", () => {
      draggedIndex = null;
      clearDragHighlights();
    });
  }

  function render(): void {
    const fragment = document.createDocumentFragment();

    blocks.forEach((block, index) => {
      const plugin = BlockPlugins[block.type] as BlockPlugin<Block> | undefined;
      if (!plugin) return;

      const node = plugin.render(
        block,
        (newBlock: Block) => {
          blocks[index] = newBlock;
          sync();
        },
        uploadCtx
      );

      const removeBtn = Button({
        title: "Remove",
        classes: "buttonx",
        events: {
          click: () => {
            blocks.splice(index, 1);
            render();
            sync();
          },
        },
      });

      node.appendChild(removeBtn);
      setupDrag(node, index);
      fragment.appendChild(node);
    });

    blocksContainer.replaceChildren(fragment);
  }

  function addBlock(type: BlockType): void {
    const plugin = BlockPlugins[type];
    if (!plugin) {
      console.warn("Unknown block type:", type);
      return;
    }
    blocks.push(plugin.create());
    render();
    sync();
  }

  function getSanitizedBlocks(): Block[] {
    const result: Block[] = [];
    for (const block of blocks) {
      const plugin = BlockPlugins[block.type] as BlockPlugin<Block> | undefined;
      const clean = plugin?.sanitize(block);
      if (clean) result.push(clean);
    }
    return result;
  }

  return {
    setBlocks: (next: Block[]) => {
      blocks = Array.isArray(next) ? next.map((b) => ({ ...b })) : [];
      render();
      sync();
    },
    addBlock,
    getBlocks: () => blocks,
    getSanitizedBlocks,
    render,
    sync,
  };
}