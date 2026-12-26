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

export interface BlockPlugin<T extends Block = Block> {
  create: () => T;
  render: (block: T, update: (newBlock: T) => void, uploadCtx?: UploadContext) => HTMLElement;
  sanitize: (b: T) => T | null;
}

export interface PostField {
  id: string;
  label: string;
  type: string;
  options?: string[];
  placeholder?: string;
}

export interface PostTypeConfig {
  label: string;
  availableBlocks: BlockType[];
  fields: PostField[];
}

export interface Post {
  postid?: string | number;
  type?: string;
  title?: string;
  hashtags?: string[];
  category?: string;
  subcategory?: string;
  blocks?: Block[] | unknown[];
  [key: string]: unknown;
}

export interface RenderPostEditorOptions {
  isLoggedIn: boolean;
  postId?: string | number;
  contentContainer: HTMLElement;
  mode: "create" | "edit";
}

export interface SelectGroupOptions {
  id: string;
  label: string;
  value: string;
  options: string[];
  required?: boolean;
}

export interface TextGroupOptions {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  required?: boolean;
}

/* ---------------------- BLOCK PLUGINS ---------------------- */
export const BlockPlugins: { [K in BlockType]: BlockPlugin<Extract<Block, { type: K }>> } = {
  text: {
    create: () => ({ type: "text", content: "" }),
    render: (block, update) => {
      const input = createElement("textarea", { rows: "3" }, [
        block.content || "",
      ]) as HTMLTextAreaElement;
      input.setAttribute("name", "textin");
      input.addEventListener("input", () => update({ ...block, content: input.value }));

      return createElement("div", { class: "block block-text" }, [
        createElement("span", { class: "block-label" }, ["Text Block"]),
        input,
      ]);
    },
    sanitize: (b) => (b.content?.trim() ? b : null),
  },

  image: {
    create: () => ({ type: "image", url: "" }),
    render: (block, update, uploadCtx) => {
      const fileInput = createElement("input", {
        type: "file",
        accept: "image/*",
      }) as HTMLInputElement;

      const preview = createElement("img", {
        class: "image-preview",
      }) as HTMLImageElement;

      if (block.url) {
        const baseName = String(block.url).includes(".")
          ? String(block.url).substring(0, String(block.url).lastIndexOf("."))
          : String(block.url);
        preview.setAttribute(
          "src",
          resolveImagePath(EntityType.BLOGPOST, PictureType.THUMB, `${baseName}.jpg`)
        );
      }

      fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];

        if (!file) {
          return;
        }

        if (!file.type.startsWith("image/")) {
          Notify("Please upload a valid image file.", {
            type: "error",
          });
          return;
        }

        try {
          Notify("Uploading image...", {
            type: "info",
            duration: 2000,
          });

          const uploadedImage = await uploadFile({
            id: crypto.randomUUID(),
            file,
            key: getUploadKey(file),
            entityType: uploadCtx?.entityType || EntityType.BLOGPOST,
            entityId: String(uploadCtx?.entityId || EntityType.BLOGPOST),
          });

          const imageKey =
            uploadedImage?.["savedname"] ||
            uploadedImage?.filename ||
            uploadedImage?.key ||
            uploadedImage?.["name"] ||
            uploadedImage?.["fileName"] ||
            "";

          const returnedUrl =
            uploadedImage?.url || uploadedImage?.["src"] || uploadedImage?.["path"] || "";

          if (!imageKey && !returnedUrl) {
            throw new Error("Image upload failed.");
          }

          const finalUrlOrKey = String(returnedUrl || imageKey);

          update({
            ...block,
            url: finalUrlOrKey,
          });

          if (/^https?:\/\//i.test(finalUrlOrKey)) {
            preview.setAttribute("src", finalUrlOrKey);
          } else {
            const baseName = String(finalUrlOrKey).includes(".")
              ? String(finalUrlOrKey).substring(0, String(finalUrlOrKey).lastIndexOf("."))
              : String(finalUrlOrKey);
            preview.setAttribute(
              "src",
              resolveImagePath(EntityType.BLOGPOST, PictureType.THUMB, `${baseName}.jpg`)
            );
          }
        } catch (err: unknown) {
          console.error("Upload failed", err);
          const message = err instanceof Error ? err.message : "Unknown error";

          Notify(`Upload failed: ${message}`, {
            type: "error",
          });
        }
      });

      return createElement("div", { class: "block block-image" }, [
        createElement("span", { class: "block-label" }, ["Image Block"]),
        fileInput,
        preview,
      ]);
    },
    sanitize: (b) => (String(b.url || "").trim() ? b : null),
  },

  code: {
    create: () => ({ type: "code", language: "js", content: "" }),
    render: (block, update) => {
      const langInput = createElement("input", {
        type: "text",
        placeholder: "Language",
        value: block.language || "",
      }) as HTMLInputElement;

      const codeArea = createElement("textarea", { rows: "5" }, [
        block.content || "",
      ]) as HTMLTextAreaElement;

      langInput.addEventListener("input", () => update({ ...block, language: langInput.value }));
      codeArea.addEventListener("input", () => update({ ...block, content: codeArea.value }));

      return createElement("div", { class: "block block-code" }, [
        createElement("span", { class: "block-label" }, ["Code Block"]),
        langInput,
        codeArea,
      ]);
    },
    sanitize: (b) => (b.content?.trim() ? b : null),
  },

  video: {
    create: () => ({ type: "video", url: "", caption: "" }),
    render: (block, update) => {
      const urlInput = createElement("input", {
        type: "text",
        placeholder: "Video URL",
        value: block.url || "",
      }) as HTMLInputElement;

      const captionInput = createElement("input", {
        type: "text",
        placeholder: "Caption",
        value: block.caption || "",
      }) as HTMLInputElement;

      const preview = createElement("video", {
        controls: true,
        class: "video-preview",
      }) as HTMLVideoElement;

      if (block.url) {
        preview.setAttribute("src", block.url);
      }

      urlInput.addEventListener("input", () => {
        update({ ...block, url: urlInput.value });
        preview.setAttribute("src", urlInput.value);
      });

      captionInput.addEventListener("input", () =>
        update({ ...block, caption: captionInput.value })
      );

      return createElement("div", { class: "block block-video" }, [
        createElement("span", { class: "block-label" }, ["Video Block"]),
        urlInput,
        captionInput,
        preview,
      ]);
    },
    sanitize: (b) => (b.url?.trim() ? b : null),
  },
};

/* ---------------------- POST TYPE PLUGINS ---------------------- */
export const PostTypes: Record<string, PostTypeConfig> = {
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
export function createSelectGroup({
  id,
  label,
  value,
  options,
  required = false,
}: SelectGroupOptions): HTMLElement {
  return createFormGroup({
    type: "select",
    id,
    name: id,
    label,
    value,
    options,
    required,
  });
}

export function createTextGroup({
  id,
  label,
  value,
  placeholder,
  required = false,
}: TextGroupOptions): HTMLElement {
  return createFormGroup({
    type: "text",
    id,
    name: id,
    label,
    value,
    placeholder,
    required,
  });
}

/* ---------------------- BLOCK MANAGER ---------------------- */
export function createBlockManager(
  blocksContainer: HTMLElement,
  blocksTextarea: HTMLElement,
  uploadCtx?: UploadContext
) {
  let blocks: Block[] = [];

  function sync(): void {
    const textarea = blocksTextarea.querySelector("textarea") as HTMLTextAreaElement | null;
    if (textarea) {
      textarea.value = JSON.stringify(blocks, null, 2);
    }
  }

  function setupDrag(node: HTMLElement, i: number): void {
    node.setAttribute("draggable", "true");

    node.addEventListener("dragstart", (e: DragEvent) => {
      e.dataTransfer?.setData("text/plain", String(i));
    });

    node.addEventListener("dragover", (e: DragEvent) => {
      e.preventDefault();
      node.classList.add("drag-over");
    });

    node.addEventListener("dragleave", () => {
      node.classList.remove("drag-over");
    });

    node.addEventListener("drop", (e: DragEvent) => {
      e.preventDefault();
      node.classList.remove("drag-over");

      const dataStr = e.dataTransfer?.getData("text/plain");
      if (!dataStr) {
        return;
      }

      const fromIndex = parseInt(dataStr, 10);
      if (Number.isNaN(fromIndex) || fromIndex === i) {
        return;
      }

      const moved = blocks[fromIndex];
      if (!moved) {
        return;
      }

      blocks.splice(fromIndex, 1);
      blocks.splice(i, 0, moved);
      render();
      sync();
    });
  }

  function render(): void {
    blocksContainer.replaceChildren();

    blocks.forEach((block, i) => {
      const plugin = BlockPlugins[block.type] as BlockPlugin<Block> | undefined;
      if (!plugin) {
        return;
      }

      const node = plugin.render(
        block,
        (newBlock: Block) => {
          blocks[i] = newBlock;
          sync();
        },
        uploadCtx
      );

      const removeBtn = Button({
        title: "Remove",
        id: `remove-${i}`,
        classes: "buttonx",
        events: {
          click: () => {
            blocks.splice(i, 1);
            render();
            sync();
          },
        },
      });

      node.appendChild(removeBtn);
      setupDrag(node, i);
      blocksContainer.appendChild(node);
    });
  }

  function addBlock(type: BlockType): void {
    const plugin = BlockPlugins[type];
    if (!plugin) {
      return console.warn("Unknown block type:", type);
    }

    blocks.push(plugin.create());
    render();
    sync();
  }

  function getSanitizedBlocks(): Block[] {
    return blocks
      .map((b) => {
        const plugin = BlockPlugins[b.type] as BlockPlugin<Block> | undefined;
        return plugin?.sanitize(b) ?? null;
      })
      .filter((b): b is Block => b !== null);
  }

  return {
    setBlocks: (b: Block[]) => {
      blocks = Array.isArray(b) ? b : [];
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